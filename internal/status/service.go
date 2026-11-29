// Package status provides a read-only view of FastDeploy and live services.
package status

import (
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/FastR-D/FastResearch/internal/config"
)

type App struct {
	ID            string `json:"id"`
	Name          string `json:"name"`
	Repository    string `json:"repository"`
	DefaultBranch string `json:"defaultBranch"`
	PublicURL     string `json:"publicUrl"`
	LegacyApp     string `json:"-"`
	HealthURL     string `json:"-"`
	Unit          string `json:"-"`
}

type Deployment struct {
	Tag        string `json:"tag"`
	SHA        string `json:"sha"`
	RunID      string `json:"runId"`
	Release    string `json:"release"`
	DeployedAt string `json:"deployedAt"`
}

type Event struct {
	Deployment
	Timestamp  string `json:"timestamp"`
	App        string `json:"app"`
	Repository string `json:"repository"`
	Operation  string `json:"operation"`
	Status     string `json:"status"`
	DurationMs int64  `json:"durationMs"`
	Error      string `json:"error"`
}

type Commit struct {
	SHA       string `json:"latestCommitSha"`
	Message   string `json:"latestCommitMessage"`
	Author    string `json:"latestCommitAuthor"`
	Date      string `json:"latestCommitDate"`
	URL       string `json:"latestCommitUrl"`
	CheckedAt string `json:"githubCheckedAt"`
	Error     string `json:"githubError"`
}

type Project struct {
	App
	Deployment
	Commit
	HealthStatus         string `json:"healthStatus"`
	HTTPStatus           int    `json:"httpStatus"`
	LatencyMs            int64  `json:"latencyMs"`
	HealthError          string `json:"healthError"`
	SyncState            string `json:"syncState"`
	CompareURL           string `json:"compareUrl"`
	LastDeployStatus     string `json:"lastDeployStatus"`
	LastDeployOperation  string `json:"lastDeployOperation"`
	LastDeployDurationMs int64  `json:"lastDeployDurationMs"`
	LastDeployError      string `json:"lastDeployError"`
}

type Overview struct {
	RefreshedAt string    `json:"refreshedAt"`
	Projects    []Project `json:"projects"`
	History     []Event   `json:"history"`
}

type commitCache struct {
	commit  Commit
	etag    string
	fetched time.Time
}

type Service struct {
	config      config.Config
	client      *http.Client
	githubBase  string
	now         func() time.Time
	systemctl   func(context.Context, string) ([]byte, error)
	mu          sync.Mutex // Serializes snapshots and coalesces concurrent refresh requests.
	snapshot    Overview
	expires     time.Time
	githubMu    sync.Mutex
	commits     map[string]commitCache
	requests    []time.Time
	githubRetry time.Time
}

func New(c config.Config) *Service {
	if c.StatusCacheTTL <= 0 {
		c.StatusCacheTTL = 30 * time.Second
	}
	// Do not follow redirects: credentials and readiness probes stay at their intended host.
	return &Service{config: c, client: &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}, githubBase: "https://api.github.com", now: time.Now, commits: map[string]commitCache{}, systemctl: func(ctx context.Context, unit string) ([]byte, error) {
		return exec.CommandContext(ctx, "systemctl", "--user", "is-active", unit).Output()
	}}
}

func defaults() []App {
	return []App{
		{"fastresearch", "FastResearch", "FastR-D/FastResearch", "main", "https://fastrd.io", "research", "http://127.0.0.1:8787/api/health", "fastresearch.service"},
		{"fastcas", "FastCAS", "FastR-D/FastCAS", "main", "https://cas.fastrd.io", "cas", "http://127.0.0.1:8900/health/ready", "fastcas.service"},
		{"fastwrite", "FastWrite", "FastR-D/FastWrite", "main", "https://write.fastrd.io", "write", "http://127.0.0.1:3003/api/health", "fastdeploy-fastwrite.service"},
		{"fastfigure", "FastFigure", "FastR-D/FastFigure", "main", "https://figure.fastrd.io", "figure", "http://127.0.0.1:5178/api/health", "fastdeploy-fastfigure.service"},
		{"fastppt", "FastPPT", "FastR-D/FastPPT", "main", "https://ppt.fastrd.io", "ppt", "http://127.0.0.1:4318/api/health", "fastdeploy-fastppt.service"},
		{"fastread", "FastRead", "FastR-D/FastRead", "main", "https://read.fastrd.io", "read", "http://127.0.0.1:8584/api/health", "fastdeploy-fastread-api.service"},
		{"fastnews", "FastNews", "FastR-D/FastNews", "main", "https://news.fastrd.io", "news", "http://127.0.0.1:8788/api/health", "fastnews.service"},
		{"fasttask", "FastTask", "FastR-D/FastTask", "main", "https://task.fastrd.io", "task", "http://127.0.0.1:10000/health/ready", "fasttask.service"},
		{"fastlabs", "FastLabs", "FastR-D/FastLabs", "main", "https://fastlabs.fastrd.io", "labs", "http://127.0.0.1:8789/api/health", "fastdeploy-fastlabs.service"},
		{"fastinsight", "FastInsight", "FastR-D/FastInsight", "main", "https://insight.fastrd.io", "insight", "", "fastinsight-feishu.service"},
		{"fastharness", "FastHarness", "FastR-D/FastHarness", "main", "", "harness", "http://127.0.0.1:4781/healthz", "fastharness.service"},
		{"agenthost", "AgentHost", "FastR-D/AgentHost", "master", "https://agenthost.fastrd.io", "agenthost", "http://127.0.0.1:8080/healthz#http200", "agenthost.service"},
	}
}

func loadApps(path string) []App {
	apps := defaults()
	data, err := os.ReadFile(path)
	if err != nil {
		return apps
	}
	var catalog map[string]json.RawMessage
	if json.Unmarshal(data, &catalog) != nil {
		return apps
	}
	if wrapped, ok := catalog["apps"]; ok {
		if json.Unmarshal(wrapped, &catalog) != nil {
			return apps
		}
	}
	for i := range apps {
		var fields map[string]json.RawMessage
		if json.Unmarshal(catalog[apps[i].ID], &fields) != nil {
			continue
		}
		a := &apps[i]
		for key, target := range map[string]*string{"repository": &a.Repository, "default_branch": &a.DefaultBranch, "public_url": &a.PublicURL, "legacy_app": &a.LegacyApp, "health_url": &a.HealthURL, "unit": &a.Unit} {
			if raw, ok := fields[key]; ok {
				var value string
				if string(raw) == "null" || json.Unmarshal(raw, &value) == nil {
					*target = value
				}
			}
		}
		// Catalog paths may only select a single app directory.
		if a.LegacyApp == "" || filepath.Base(a.LegacyApp) != a.LegacyApp || a.LegacyApp == "." || a.LegacyApp == ".." {
			a.LegacyApp = defaults()[i].LegacyApp
		}
	}
	return apps
}

// Decode only explicitly public fields. Never serialize environment/configuration or raw logs.
func metadata(data []byte) (map[string]json.RawMessage, error) {
	var m map[string]json.RawMessage
	err := json.Unmarshal(data, &m)
	if err == nil && m == nil {
		err = fmt.Errorf("expected object")
	}
	return m, err
}
func field(m map[string]json.RawMessage, names ...string) string {
	for _, name := range names {
		raw := m[name]
		var s string
		if json.Unmarshal(raw, &s) == nil {
			return s
		}
		var n json.Number
		if json.Unmarshal(raw, &n) == nil && string(n) != "" {
			return string(n)
		}
	}
	return ""
}
func deployment(m map[string]json.RawMessage) Deployment {
	return Deployment{Tag: field(m, "tag"), SHA: field(m, "sha"), RunID: field(m, "run_id", "runId"), Release: field(m, "release"), DeployedAt: field(m, "deployed_at", "deployedAt")}
}
func readDeployment(root string, app App) Deployment {
	if root == "" {
		return Deployment{}
	}
	for _, suffix := range []string{"fastdeploy-active.json", "current/.fastdeploy/release.json"} {
		path := filepath.Join(root, app.LegacyApp, suffix)
		data, err := os.ReadFile(path)
		if err != nil {
			continue
		}
		m, err := metadata(data)
		if err != nil || (field(m, "tag") == "" && field(m, "sha") == "") {
			continue
		}
		d := deployment(m)
		if d.DeployedAt == "" {
			if info, err := os.Stat(path); err == nil {
				d.DeployedAt = info.ModTime().UTC().Format(time.RFC3339)
			}
		}
		return d
	}
	return Deployment{}
}

func readHistory(path string, apps []App) ([]Event, map[string]Event) {
	events := []Event{}
	latest := map[string]Event{}
	f, err := os.Open(path)
	if err != nil {
		return events, latest
	}
	defer f.Close()
	// ReadLine permits skipping oversized records without losing subsequent valid lines.
	reader := bufio.NewReader(f)
	for {
		line, more, err := reader.ReadLine()
		if err != nil {
			break
		}
		data := append([]byte(nil), line...)
		oversized := false
		for more {
			line, more, err = reader.ReadLine()
			if len(data)+len(line) > 1<<20 {
				oversized = true
			}
			if !oversized {
				data = append(data, line...)
			}
			if err != nil {
				break
			}
		}
		if oversized {
			continue
		}
		m, err := metadata(data)
		if err != nil {
			continue
		}
		e := Event{Deployment: deployment(m), Timestamp: field(m, "timestamp", "deployed_at", "finished_at"), App: field(m, "app", "app_id", "legacy_app"), Operation: field(m, "operation"), Status: field(m, "status")}
		stamp, err := time.Parse(time.RFC3339Nano, e.Timestamp)
		if err != nil || e.App == "" || e.Status == "" {
			continue
		}
		e.Timestamp = stamp.UTC().Format(time.RFC3339Nano)
		e.DurationMs, _ = strconv.ParseInt(field(m, "duration_ms", "durationMs"), 10, 64)
		// Arbitrary exception text can contain secrets; expose a safe error summary only.
		if field(m, "error") != "" {
			e.Error = "Deployment reported an error; consult private FastDeploy logs."
		}
		for _, app := range apps {
			if e.App == app.ID || e.App == app.LegacyApp {
				e.App = app.ID
				e.Repository = app.Repository
				break
			}
		}
		if old, ok := latest[e.App]; !ok || eventTime(e).After(eventTime(old)) || eventTime(e).Equal(eventTime(old)) {
			latest[e.App] = e
		}
		events = append(events, e)
		sort.SliceStable(events, func(i, j int) bool { return eventTime(events[i]).After(eventTime(events[j])) })
		if len(events) > 50 {
			events = events[:50]
		}
	}
	return events, latest
}
func eventTime(e Event) time.Time { t, _ := time.Parse(time.RFC3339Nano, e.Timestamp); return t }

func (s *Service) probe(ctx context.Context, app App) (state string, code int, latency int64, problem string) {
	start := time.Now()
	defer func() { latency = time.Since(start).Milliseconds() }()
	if app.HealthURL == "" {
		if app.Unit == "" {
			return "unknown", 0, 0, "No health probe configured"
		}
		ctx, cancel := context.WithTimeout(ctx, 2*time.Second)
		defer cancel()
		output, err := s.systemctl(ctx, app.Unit)
		switch strings.TrimSpace(string(output)) {
		case "active":
			return "healthy", 0, 0, ""
		case "inactive", "failed":
			return "down", 0, 0, "Service is inactive or failed"
		case "activating", "deactivating", "reloading":
			return "degraded", 0, 0, "Service is transitioning"
		}
		if err != nil {
			return "unknown", 0, 0, "Service manager unavailable or timed out"
		}
		return "unknown", 0, 0, "Service state unavailable"
	}
	ctx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, strings.TrimSuffix(app.HealthURL, "#http200"), nil)
	if err != nil {
		return "unknown", 0, 0, "Invalid health probe configuration"
	}
	res, err := s.client.Do(req)
	if err != nil {
		return "down", 0, 0, "Health probe unreachable or timed out"
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return "down", res.StatusCode, 0, fmt.Sprintf("Health probe returned HTTP %d", res.StatusCode)
	}
	if strings.HasSuffix(app.HealthURL, "#http200") {
		return "healthy", res.StatusCode, 0, ""
	}
	var body map[string]any
	if json.NewDecoder(io.LimitReader(res.Body, 1<<20)).Decode(&body) == nil {
		state, _ := body["status"].(string)
		if body["ok"] == true || body["ready"] == true || state == "ok" || state == "healthy" || state == "ready" {
			return "healthy", res.StatusCode, 0, ""
		}
	}
	return "degraded", res.StatusCode, 0, "Health response did not report readiness"
}

func syncState(repo, deployed, latest string) (string, string) {
	if deployed == "" {
		return "undeployed", ""
	}
	if latest == "" {
		return "unknown", ""
	}
	a, b := strings.ToLower(deployed), strings.ToLower(latest)
	if strings.HasPrefix(a, b) || strings.HasPrefix(b, a) {
		return "up_to_date", ""
	}
	return "behind", "https://github.com/" + repo + "/compare/" + url.PathEscape(deployed) + "..." + url.PathEscape(latest)
}

func (s *Service) latest(ctx context.Context, app App, force bool) Commit {
	key := app.Repository + "/" + app.DefaultBranch
	now := s.now()
	s.githubMu.Lock()
	cached := s.commits[key]
	ttl := 120 * time.Second
	if force {
		ttl = 15 * time.Second
	}
	if !cached.fetched.IsZero() && now.Sub(cached.fetched) < ttl {
		s.githubMu.Unlock()
		return cached.commit
	}
	// Reserve requests under the lock, including failures. A public refresh cannot create a burst.
	cached.fetched = now
	s.commits[key] = cached
	var recent []time.Time
	for _, t := range s.requests {
		if now.Sub(t) < time.Hour {
			recent = append(recent, t)
		}
	}
	s.requests = recent
	if now.Before(s.githubRetry) || (s.config.GitHubToken == "" && len(recent) >= 48) {
		cached.commit.Error = "GitHub request budget reached; showing last known commit"
		s.commits[key] = cached
		s.githubMu.Unlock()
		return cached.commit
	}
	s.requests = append(s.requests, now)
	s.githubMu.Unlock()
	ctx, cancel := context.WithTimeout(ctx, 4*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, s.githubBase+"/repos/"+app.Repository+"/commits/"+url.PathEscape(app.DefaultBranch), nil)
	result := cached.commit
	result.Error = "GitHub latest commit unavailable; showing last known commit"
	etag := cached.etag
	if err == nil {
		req.Header.Set("User-Agent", "FastResearch-Status")
		req.Header.Set("Accept", "application/vnd.github+json")
		if s.config.GitHubToken != "" {
			req.Header.Set("Authorization", "Bearer "+s.config.GitHubToken)
		}
		if cached.etag != "" {
			req.Header.Set("If-None-Match", cached.etag)
		}
		res, e := s.client.Do(req)
		if e == nil {
			defer res.Body.Close()
			if res.StatusCode == http.StatusNotModified && result.SHA != "" {
				result.Error = ""
				result.CheckedAt = now.UTC().Format(time.RFC3339)
			}
			if res.StatusCode == http.StatusOK {
				var payload struct {
					SHA    string `json:"sha"`
					Commit struct {
						Message string `json:"message"`
						Author  struct {
							Name string `json:"name"`
							Date string `json:"date"`
						} `json:"author"`
					} `json:"commit"`
				}
				if json.NewDecoder(io.LimitReader(res.Body, 2<<20)).Decode(&payload) == nil && payload.SHA != "" {
					result = Commit{SHA: payload.SHA, Message: strings.SplitN(payload.Commit.Message, "\n", 2)[0], Author: payload.Commit.Author.Name, Date: payload.Commit.Author.Date, URL: "https://github.com/" + app.Repository + "/commit/" + url.PathEscape(payload.SHA), CheckedAt: now.UTC().Format(time.RFC3339)}
					etag = res.Header.Get("ETag")
				}
			}
			if res.StatusCode == 403 || res.StatusCode == 429 || res.Header.Get("X-RateLimit-Remaining") == "0" {
				retry := now.Add(time.Hour)
				if unix, e := strconv.ParseInt(res.Header.Get("X-RateLimit-Reset"), 10, 64); e == nil && time.Unix(unix, 0).After(now) {
					retry = time.Unix(unix, 0).Add(time.Second)
				}
				if seconds, e := strconv.Atoi(res.Header.Get("Retry-After")); e == nil && seconds > 0 {
					retry = now.Add(time.Duration(seconds) * time.Second)
				}
				s.githubMu.Lock()
				s.githubRetry = retry
				s.githubMu.Unlock()
			}
		}
	}
	s.githubMu.Lock()
	s.commits[key] = commitCache{result, etag, now}
	s.githubMu.Unlock()
	return result
}

// Overview returns an immutable snapshot; concurrent callers share the completed refresh.
func (s *Service) Overview(ctx context.Context, force bool) Overview {
	requested := s.now()
	s.mu.Lock()
	defer s.mu.Unlock()
	if !s.expires.IsZero() && ((!force && requested.Before(s.expires)) || !requested.After(s.expires.Add(-s.config.StatusCacheTTL))) {
		return s.snapshot
	}
	apps := loadApps(s.config.FastDeployAppsFile)
	history, latest := readHistory(s.config.FastDeployHistory, apps)
	result := Overview{Projects: make([]Project, len(apps)), History: history}
	var wg sync.WaitGroup
	for i, app := range apps {
		wg.Add(1)
		go func(i int, app App) {
			defer wg.Done()
			p := Project{App: app, Deployment: readDeployment(s.config.FastDeployRoot, app)}
			// Health and GitHub each have their own deadline and run independently.
			var health sync.WaitGroup
			health.Add(1)
			go func() {
				defer health.Done()
				p.HealthStatus, p.HTTPStatus, p.LatencyMs, p.HealthError = s.probe(ctx, app)
			}()
			p.Commit = s.latest(ctx, app, force)
			p.SyncState, p.CompareURL = syncState(app.Repository, p.Deployment.SHA, p.Commit.SHA)
			e := latest[app.ID]
			p.LastDeployStatus = e.Status
			p.LastDeployOperation = e.Operation
			p.LastDeployDurationMs = e.DurationMs
			p.LastDeployError = e.Error
			health.Wait()
			result.Projects[i] = p
		}(i, app)
	}
	wg.Wait()
	result.RefreshedAt = s.now().UTC().Format(time.RFC3339)
	s.snapshot = result
	s.expires = s.now().Add(s.config.StatusCacheTTL)
	return result
}
