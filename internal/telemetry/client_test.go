package telemetry

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"sync/atomic"
	"testing"
	"time"

	"github.com/FastR-D/FastResearch/internal/config"
)

func TestBatchingAndBasicAuth(t *testing.T) {
	batches := make(chan []Event, 4)
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user, secret, ok := r.BasicAuth()
		user, _ = url.QueryUnescape(user)
		secret, _ = url.QueryUnescape(secret)
		if !ok || user != "research" || secret != "secret+%: space" || r.Method != "POST" || r.URL.Path != "/api/v1/telemetry/events" || r.Header.Get("Content-Type") != "application/json" {
			t.Error("incorrect telemetry request")
		}
		var body struct {
			Events []Event `json:"events"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			t.Error(err)
		}
		batches <- body.Events
		w.WriteHeader(200)
	}))
	defer upstream.Close()
	c := New(config.Config{Issuer: upstream.URL + "/", ClientID: "research", ClientSecret: "secret+%: space"})
	if c.eventsHTTP.Timeout != 4*time.Second || c.overviewHTTP.Timeout != 5*time.Second {
		t.Fatal("incorrect timeouts")
	}
	for i := 0; i < 105; i++ {
		c.Emit(Event{Subject: "member", Module: "workspace", MetricType: "active_seconds", Value: 60})
	}
	c.Close()
	if len(batches) != 2 {
		t.Fatalf("expected two batches, got %d", len(batches))
	}
	keys := map[string]bool{}
	total := 0
	for len(batches) > 0 {
		batch := <-batches
		if len(batch) > 100 || len(batch) == 0 {
			t.Fatal("invalid batch size", len(batch))
		}
		for _, e := range batch {
			if e.Subject != "member" || e.MetricType != "active_seconds" || e.Value != 60 || e.Unit != "seconds" || e.OccurredAt.IsZero() || e.IdempotencyKey == "" || keys[e.IdempotencyKey] {
				t.Fatalf("invalid event: %+v", e)
			}
			keys[e.IdempotencyKey] = true
			total++
		}
	}
	if total != 105 {
		t.Fatal(total)
	}
	c.Emit(Event{Subject: "member"}) // Closing safely disables further reports.
}

func TestReportingDoesNotBlockAndQueueIsBounded(t *testing.T) {
	started, release := make(chan struct{}), make(chan struct{})
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		select {
		case <-started:
		default:
			close(started)
		}
		<-release
	}))
	defer upstream.Close()
	c := New(config.Config{Issuer: upstream.URL, ClientID: "research", ClientSecret: "secret+%: space"})
	defer c.Close()
	defer close(release)
	c.Emit(Event{Subject: "member"})
	select {
	case <-started:
	case <-time.After(2 * time.Second):
		t.Fatal("batch was not sent")
	}
	done := make(chan struct{})
	go func() {
		for i := 0; i < 2000; i++ {
			c.Emit(Event{Subject: "member"})
		}
		close(done)
	}()
	select {
	case <-done:
	case <-time.After(time.Second):
		t.Fatal("Emit blocked on upstream")
	}
	c.mu.Lock()
	queued := len(c.queue)
	c.mu.Unlock()
	if queued != 1000 {
		t.Fatal("queue is not bounded", queued)
	}
}

func TestOverviewAuthCacheAndQueryIsolation(t *testing.T) {
	var calls atomic.Int32
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		user, secret, ok := r.BasicAuth()
		user, _ = url.QueryUnescape(user)
		secret, _ = url.QueryUnescape(secret)
		if !ok || user != "research" || secret != "secret+%: space" || r.Method != "GET" || r.URL.Path != "/api/v1/telemetry/overview" {
			t.Error("incorrect overview request")
		}
		_ = json.NewEncoder(w).Encode(map[string]string{"range": r.URL.Query().Get("range"), "client_id": r.URL.Query().Get("client_id"), "subject": r.URL.Query().Get("subject")})
	}))
	defer upstream.Close()
	c := New(config.Config{Issuer: upstream.URL, ClientID: "research", ClientSecret: "secret+%: space"})
	for i, query := range []queryKey{{"7d", "write & read", "me+1"}, {"7d", "write & read", "me+1"}, {"30d", "write & read", "me+1"}, {"7d", "other", "me+1"}, {"7d", "write & read", "other"}, {"7d", "write & read", ""}} {
		data, err := c.Overview(context.Background(), query.Range, query.ClientID, query.Subject)
		if err != nil {
			t.Fatal(err)
		}
		var got map[string]string
		if err := json.Unmarshal(data, &got); err != nil {
			t.Fatal(err)
		}
		if got["range"] != query.Range || got["client_id"] != query.ClientID || got["subject"] != query.Subject {
			t.Fatal("query corrupted", got)
		}
		expected := i
		if i == 0 {
			expected = 1
		}
		if calls.Load() != int32(expected) {
			t.Fatal("cache isolation failure", calls.Load())
		}
		data[0] = 'x' // Caller mutation must not corrupt cached data.
	}
	c.mu.Lock()
	key := queryKey{"7d", "write & read", "me+1"}
	entry := c.cache[key]
	entry.expires = time.Now().Add(-time.Second)
	c.cache[key] = entry
	c.mu.Unlock()
	if _, err := c.Overview(context.Background(), key.Range, key.ClientID, key.Subject); err != nil {
		t.Fatal(err)
	}
	if calls.Load() != 6 {
		t.Fatal("expired cache was reused")
	}
}
func TestUnconfiguredAndUpstreamFailures(t *testing.T) {
	for _, cfg := range []config.Config{{}, {Issuer: "http://127.0.0.1", ClientID: "research"}} {
		c := New(cfg)
		if c.Configured() {
			t.Fatal("incomplete credentials enabled telemetry")
		}
		c.Emit(Event{Subject: "member"})
		if _, err := c.Overview(context.Background(), "7d", "", "member"); err == nil {
			t.Fatal("unconfigured overview accepted")
		}
		c.Close()
	}
	var calls atomic.Int32
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		if r.URL.Query().Get("range") == "7d" {
			w.WriteHeader(503)
		} else {
			_, _ = w.Write([]byte(`null`))
		}
	}))
	c := New(config.Config{Issuer: upstream.URL, ClientID: "research", ClientSecret: "secret+%: space"})
	for _, span := range []string{"7d", "7d", "30d"} {
		if _, err := c.Overview(context.Background(), span, "", "member"); err == nil {
			t.Fatal("upstream failure accepted")
		}
	}
	if calls.Load() != 3 {
		t.Fatal("failure was cached")
	}
	upstream.Close()
	if _, err := c.Overview(context.Background(), "90d", "", "member"); err == nil {
		t.Fatal("unreachable upstream accepted")
	}
}
