// Package telemetry provides bounded, best-effort reporting without delaying requests.
package telemetry

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	"github.com/FastR-D/FastResearch/internal/config"
)

type Event struct {
	IdempotencyKey string    `json:"idempotency_key"`
	Subject        string    `json:"subject"`
	Module         string    `json:"module"`
	MetricType     string    `json:"metric_type"`
	Value          int64     `json:"value"`
	Unit           string    `json:"unit"`
	ResourceID     string    `json:"resource_id,omitempty"`
	OccurredAt     time.Time `json:"occurred_at"`
}
type queryKey struct{ Range, ClientID, Subject string }
type cached struct {
	data    json.RawMessage
	expires time.Time
}
type Client struct {
	issuer, clientID, secret string
	eventsHTTP, overviewHTTP *http.Client
	mu                       sync.Mutex
	queue                    []Event
	running, closed          bool
	workers                  sync.WaitGroup
	cache                    map[queryKey]cached
}

func New(c config.Config) *Client {
	noRedirect := func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	return &Client{issuer: strings.TrimRight(c.Issuer, "/"), clientID: c.ClientID, secret: c.ClientSecret,
		eventsHTTP: &http.Client{Timeout: 4 * time.Second, CheckRedirect: noRedirect}, overviewHTTP: &http.Client{Timeout: 5 * time.Second, CheckRedirect: noRedirect}, cache: make(map[queryKey]cached)}
}
func (c *Client) Configured() bool {
	return c != nil && c.issuer != "" && c.clientID != "" && c.secret != ""
}

// Emit never waits on network I/O. A full queue drops new events; telemetry must
// not exhaust resources or interfere with the application during an outage.
func (c *Client) Emit(e Event) {
	if !c.Configured() || e.Subject == "" {
		return
	}
	if e.IdempotencyKey == "" {
		var key [16]byte
		if _, err := rand.Read(key[:]); err != nil {
			return
		}
		e.IdempotencyKey = hex.EncodeToString(key[:])
	}
	if e.OccurredAt.IsZero() {
		e.OccurredAt = time.Now().UTC()
	}
	if e.Unit == "" {
		e.Unit = "count"
		if e.MetricType == "active_seconds" {
			e.Unit = "seconds"
		}
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.closed || len(c.queue) >= 1000 {
		return
	}
	c.queue = append(c.queue, e)
	if !c.running {
		c.running = true
		c.workers.Add(1)
		go c.run()
	}
}
func (c *Client) run() {
	defer c.workers.Done()
	timer := time.NewTimer(500 * time.Millisecond)
	defer timer.Stop()
	<-timer.C
	for {
		c.mu.Lock()
		if len(c.queue) == 0 {
			c.running = false
			c.mu.Unlock()
			return
		}
		n := min(len(c.queue), 100)
		batch := append([]Event(nil), c.queue[:n]...)
		c.queue = c.queue[n:]
		c.mu.Unlock()
		payload, _ := json.Marshal(struct {
			Events []Event `json:"events"`
		}{batch})
		// Best effort, with no unbounded retries during a provider outage.
		req, err := http.NewRequest(http.MethodPost, c.issuer+"/api/v1/telemetry/events", bytes.NewReader(payload))
		if err != nil {
			continue
		}
		req.SetBasicAuth(url.QueryEscape(c.clientID), url.QueryEscape(c.secret))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("X-FastCAS-Activity-Aggregation", "daily")
		if res, err := c.eventsHTTP.Do(req); err == nil {
			_, _ = io.Copy(io.Discard, io.LimitReader(res.Body, 4096))
			res.Body.Close()
		}
	}
}

// Close stops accepting events and waits for the bounded queue to drain.
func (c *Client) Close() {
	if c == nil {
		return
	}
	c.mu.Lock()
	c.closed = true
	c.mu.Unlock()
	c.workers.Wait()
}
func (c *Client) Overview(ctx context.Context, rangeStr, clientID, subject string) (json.RawMessage, error) {
	if !c.Configured() {
		return nil, errors.New("telemetry not configured")
	}
	key := queryKey{rangeStr, clientID, subject}
	c.mu.Lock()
	hit, ok := c.cache[key]
	c.mu.Unlock()
	if ok && time.Now().Before(hit.expires) {
		return bytes.Clone(hit.data), nil
	}
	q := url.Values{"range": {rangeStr}, "client_id": {clientID}, "subject": {subject}, "include_analytics": {"true"}}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, c.issuer+"/api/v1/telemetry/overview?"+q.Encode(), nil)
	if err != nil {
		return nil, err
	}
	req.SetBasicAuth(url.QueryEscape(c.clientID), url.QueryEscape(c.secret))
	res, err := c.overviewHTTP.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("telemetry overview status %d", res.StatusCode)
	}
	data, err := io.ReadAll(io.LimitReader(res.Body, (8<<20)+1))
	if err != nil {
		return nil, err
	}
	data = bytes.TrimSpace(data)
	if len(data) == 0 || len(data) > 8<<20 || data[0] != '{' || !json.Valid(data) {
		return nil, errors.New("invalid telemetry overview")
	}
	c.mu.Lock()
	for k, v := range c.cache {
		if time.Now().After(v.expires) {
			delete(c.cache, k)
		}
	}
	if len(c.cache) >= 256 {
		clear(c.cache)
	}
	c.cache[key] = cached{bytes.Clone(data), time.Now().Add(30 * time.Second)}
	c.mu.Unlock()
	return data, nil
}
