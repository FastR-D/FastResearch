package status

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/FastR-D/FastResearch/internal/config"
)

func put(t *testing.T, path, body string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(body), 0600); err != nil {
		t.Fatal(err)
	}
}

func TestDeployment(t *testing.T) {
	root := t.TempDir()
	app := defaults()[0]
	path := filepath.Join(root, app.LegacyApp, "fastdeploy-active.json")
	put(t, path, `{"tag":"v1","sha":"abc1234","run_id":123,"release":"v1-abc1234-123","deployed_at":"2026-11-29T01:02:03Z","env":{"SECRET":"never expose"}}`)
	got := readDeployment(root, app)
	if got.Tag != "v1" || got.SHA != "abc1234" || got.RunID != "123" || got.Release != "v1-abc1234-123" || got.DeployedAt != "2026-11-29T01:02:03Z" {
		t.Fatalf("unexpected deployment: %+v", got)
	}
	put(t, path, `{"tag":"v2","sha":"def1234","run_id":"456"}`)
	stamp := time.Date(2026, 11, 28, 12, 0, 0, 0, time.UTC)
	if err := os.Chtimes(path, stamp, stamp); err != nil {
		t.Fatal(err)
	}
	got = readDeployment(root, app)
	if got.DeployedAt != stamp.Format(time.RFC3339) || got.RunID != "456" {
		t.Fatalf("legacy deployment: %+v", got)
	}
	put(t, path, `not json`)
	put(t, filepath.Join(root, app.LegacyApp, "current/.fastdeploy/release.json"), `{"tag":"fallback","sha":"9876543"}`)
	if got := readDeployment(root, app); got.Tag != "fallback" || got.DeployedAt == "" {
		t.Fatalf("fallback: %+v", got)
	}
	if got := readDeployment("", app); got.Tag != "" {
		t.Fatal("empty root must not read working directory")
	}
}

func TestHistory(t *testing.T) {
	path := filepath.Join(t.TempDir(), "history.jsonl")
	var body strings.Builder
	body.WriteString("invalid\nnull\n{}\n{\"app\":\"fastresearch\",\"status\":\"success\",\"timestamp\":\"invalid\"}\n")
	// One older per-app event must remain attached even when it falls outside the latest 50.
	body.WriteString(`{"app":"cas","timestamp":"2026-01-01T00:00:00Z","status":"failed","error":"SECRET=private"}` + "\n")
	for i := 59; i >= 0; i-- {
		fmt.Fprintf(&body, `{"app":"research","timestamp":"2026-11-29T01:00:%02dZ","status":"success","operation":"deploy","tag":"v%d","sha":"abcdef0","run_id":123,"duration_ms":4800}`+"\n", i, i)
	}
	body.WriteString(strings.Repeat("x", (1<<20)+10) + "\n")
	body.WriteString(`{"app":"agenthost","timestamp":"2026-11-29T10:00:00+08:00","status":"rolled_back","operation":"rollback"}` + "\n")
	put(t, path, body.String())
	events, latest := readHistory(path, defaults())
	if len(events) != 50 || events[0].App != "agenthost" || events[1].Tag != "v59" || events[49].Tag != "v11" {
		t.Fatalf("history ordering/limit: %d %+v", len(events), events)
	}
	if latest["fastresearch"].DurationMs != 4800 || latest["fastresearch"].RunID != "123" || latest["fastcas"].Status != "failed" {
		t.Fatalf("latest events: %+v", latest)
	}
	raw, _ := json.Marshal(latest)
	if strings.Contains(string(raw), "SECRET") || latest["fastcas"].Error == "" {
		t.Fatal("error must be safely summarized")
	}
	events, _ = readHistory("", defaults())
	if events == nil || len(events) != 0 {
		t.Fatal("missing history should encode as []")
	}
}

func TestCatalog(t *testing.T) {
	path := filepath.Join(t.TempDir(), "apps.json")
	put(t, path, `{"apps":{"fastresearch":{"health_url":"http://localhost/ready","repository":"owner/repo","legacy_app":"../escape","env":{"TOKEN":"secret"}},"fastinsight":{"health_url":null},"agenthost":{"default_branch":"other"},"unrecognized":{"repository":"ignored"}}}`)
	apps := loadApps(path)
	if len(apps) != 12 || apps[0].Repository != "owner/repo" || apps[0].HealthURL != "http://localhost/ready" || apps[0].LegacyApp != "research" || apps[9].HealthURL != "" || apps[11].DefaultBranch != "other" || apps[1].Name != "FastCAS" {
		t.Fatalf("catalog merge: %+v", apps)
	}
	if loadApps("")[11].DefaultBranch != "master" {
		t.Fatal("AgentHost default branch")
	}
}

func TestHealth(t *testing.T) {
	cases := []struct {
		name, body, suffix, want string
		code                     int
	}{
		{"http200", "not json", "#http200", "healthy", 200},
		{"ok", `{"ok":true}`, "", "healthy", 200},
		{"ready", `{"ready":true}`, "", "healthy", 200},
		{"mixed", `{"ok":"not a boolean","ready":true}`, "", "healthy", 200},
		{"statusOK", `{"status":"ok"}`, "", "healthy", 200},
		{"statusHealthy", `{"status":"healthy"}`, "", "healthy", 200},
		{"statusReady", `{"status":"ready"}`, "", "healthy", 200},
		{"unready", `{"ok":false}`, "", "degraded", 200},
		{"malformed", `oops`, "", "degraded", 200},
		{"array", `[true]`, "", "degraded", 200},
		{"down", `{"ok":true}`, "", "down", 503},
		{"http200down", "ok", "#http200", "down", 500},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(tc.code); _, _ = w.Write([]byte(tc.body)) }))
			defer server.Close()
			s := New(config.Config{})
			state, code, latency, problem := s.probe(context.Background(), App{HealthURL: server.URL + tc.suffix})
			if state != tc.want || code != tc.code || latency < 0 || (state != "healthy" && problem == "") {
				t.Fatalf("probe: %s %d %d %s", state, code, latency, problem)
			}
		})
	}
	server := httptest.NewServer(http.NotFoundHandler())
	server.Close()
	s := New(config.Config{})
	if state, _, _, _ := s.probe(context.Background(), App{HealthURL: server.URL}); state != "down" {
		t.Fatal(state)
	}
	for _, tc := range []struct {
		output, want string
		err          error
	}{{"active\n", "healthy", nil}, {"inactive\n", "down", errors.New("exit 3")}, {"failed", "down", errors.New("exit 3")}, {"reloading", "degraded", nil}, {"", "unknown", errors.New("not installed")}} {
		s.systemctl = func(ctx context.Context, unit string) ([]byte, error) {
			if unit != "fastinsight-feishu.service" {
				t.Error(unit)
			}
			deadline, _ := ctx.Deadline()
			if time.Until(deadline) > 2*time.Second {
				t.Error("systemctl deadline")
			}
			return []byte(tc.output), tc.err
		}
		if state, _, _, _ := s.probe(context.Background(), defaults()[9]); state != tc.want {
			t.Fatalf("systemctl: %s != %s", state, tc.want)
		}
	}
}

func TestGitHubCacheAndSync(t *testing.T) {
	var calls int
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		if r.URL.Path != "/repos/FastR-D/AgentHost/commits/master" || r.Header.Get("User-Agent") != "FastResearch-Status" || r.Header.Get("Accept") != "application/vnd.github+json" || r.Header.Get("Authorization") != "Bearer test-token" {
			t.Errorf("request %s headers %+v", r.URL, r.Header)
		}
		if calls > 1 {
			if r.Header.Get("If-None-Match") != `"commit-v1"` {
				t.Error("missing ETag")
			}
			w.WriteHeader(304)
			return
		}
		w.Header().Set("ETag", `"commit-v1"`)
		_, _ = w.Write([]byte(`{"sha":"abcdef0123456789","commit":{"message":"First line\nSecond line","author":{"name":"Author","date":"2026-11-29T00:00:00Z"}}}`))
	}))
	defer server.Close()
	now := time.Date(2026, 11, 29, 0, 0, 0, 0, time.UTC)
	s := New(config.Config{GitHubToken: "test-token"})
	s.githubBase = server.URL
	s.now = func() time.Time { return now }
	app := defaults()[11]
	c := s.latest(context.Background(), app, false)
	if c.SHA != "abcdef0123456789" || c.Message != "First line" || c.Author != "Author" || c.Date == "" || c.URL != "https://github.com/FastR-D/AgentHost/commit/abcdef0123456789" {
		t.Fatalf("commit: %+v", c)
	}
	now = now.Add(14 * time.Second)
	s.latest(context.Background(), app, true)
	if calls != 1 {
		t.Fatal("force fetched before 15s")
	}
	now = now.Add(2 * time.Second)
	c = s.latest(context.Background(), app, true)
	if calls != 2 || c.Error != "" || c.SHA == "" {
		t.Fatalf("ETag reuse: %d %+v", calls, c)
	}
	now = now.Add(119 * time.Second)
	s.latest(context.Background(), app, false)
	if calls != 2 {
		t.Fatal("TTL not respected")
	}
	now = now.Add(time.Second)
	s.latest(context.Background(), app, false)
	if calls != 3 {
		t.Fatal("TTL did not expire")
	}
	for _, tc := range []struct{ deployed, latest, want string }{{"ABCDEF0", c.SHA, "up_to_date"}, {c.SHA, "ABCDEF0", "up_to_date"}, {"1234567", c.SHA, "behind"}, {"", c.SHA, "undeployed"}, {"", "", "undeployed"}, {"1234567", "", "unknown"}} {
		state, compare := syncState(app.Repository, tc.deployed, tc.latest)
		if state != tc.want || (state == "behind" && compare != "https://github.com/FastR-D/AgentHost/compare/1234567..."+c.SHA) {
			t.Fatalf("sync %s %s: %s %s", tc.deployed, tc.latest, state, compare)
		}
	}
}

func TestGitHubFailureAndBudget(t *testing.T) {
	var calls atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		if r.Header.Get("Authorization") != "" {
			t.Error("unauthenticated request has token")
		}
		w.Header().Set("Retry-After", "180")
		w.WriteHeader(429)
		_, _ = w.Write([]byte(`{"message":"private details"}`))
	}))
	defer server.Close()
	now := time.Date(2026, 11, 29, 0, 0, 0, 0, time.UTC)
	s := New(config.Config{})
	s.githubBase = server.URL
	s.now = func() time.Time { return now }
	app := defaults()[0]
	s.commits[app.Repository+"/"+app.DefaultBranch] = commitCache{commit: Commit{SHA: "abcdef0"}}
	c := s.latest(context.Background(), app, false)
	if c.SHA != "abcdef0" || c.Error == "" || strings.Contains(c.Error, "private details") {
		t.Fatalf("stale commit: %+v", c)
	}
	s.latest(context.Background(), defaults()[1], true)
	if calls.Load() != 1 {
		t.Fatal("rate limit backoff ignored")
	}
	now = now.Add(181 * time.Second)
	s.latest(context.Background(), app, false)
	if calls.Load() != 2 {
		t.Fatal("retry not resumed")
	}
	s.githubRetry = time.Time{}
	s.requests = make([]time.Time, 48)
	for i := range s.requests {
		s.requests[i] = now
	}
	now = now.Add(121 * time.Second)
	s.latest(context.Background(), app, false)
	if calls.Load() != 2 {
		t.Fatal("unauthenticated budget ignored")
	}
}

func TestOverviewCacheConcurrency(t *testing.T) {
	var healthCalls, githubCalls atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/repos/") {
			githubCalls.Add(1)
			_, _ = w.Write([]byte(`{"sha":"abcdef012345"}`))
		} else {
			healthCalls.Add(1)
			_, _ = w.Write([]byte(`{"ok":true}`))
		}
	}))
	defer server.Close()
	root := t.TempDir()
	catalog := map[string]any{}
	for _, app := range defaults() {
		catalog[app.ID] = map[string]string{"health_url": server.URL}
	}
	raw, _ := json.Marshal(catalog)
	path := filepath.Join(root, "catalog.json")
	put(t, path, string(raw))
	put(t, filepath.Join(root, "research/fastdeploy-active.json"), `{"sha":"abcdef0","tag":"v1"}`)
	history := filepath.Join(root, "history.jsonl")
	put(t, history, `{"app":"research","timestamp":"2026-11-29T00:00:00Z","status":"success","operation":"deploy","duration_ms":4800}`)
	now := time.Date(2026, 11, 29, 0, 0, 0, 0, time.UTC)
	s := New(config.Config{FastDeployRoot: root, FastDeployAppsFile: path, FastDeployHistory: history, StatusCacheTTL: 30 * time.Second})
	s.githubBase = server.URL
	s.now = func() time.Time { return now }
	var wg sync.WaitGroup
	for i := 0; i < 10; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			result := s.Overview(context.Background(), false)
			if len(result.Projects) != 12 {
				t.Error("missing projects")
			}
		}()
	}
	wg.Wait()
	if healthCalls.Load() != 12 || githubCalls.Load() != 12 {
		t.Fatalf("cache not coalesced %d %d", healthCalls.Load(), githubCalls.Load())
	}
	p := s.snapshot.Projects[0]
	if p.SyncState != "up_to_date" || p.LastDeployStatus != "success" || p.LastDeployDurationMs != 4800 {
		t.Fatalf("aggregation: %+v", p)
	}
	now = now.Add(time.Second)
	s.Overview(context.Background(), true)
	if healthCalls.Load() != 24 || githubCalls.Load() != 12 {
		t.Fatal("force should refresh health, but respect GitHub 15s")
	}
	now = now.Add(31 * time.Second)
	s.Overview(context.Background(), false)
	if healthCalls.Load() != 36 || githubCalls.Load() != 12 {
		t.Fatal("snapshot TTL independent of GitHub TTL")
	}
	now = now.Add(time.Second)
	s.Overview(context.Background(), true)
	if healthCalls.Load() != 48 || githubCalls.Load() != 24 {
		t.Fatal("force did not refresh GitHub after 15s")
	}
	raw, _ = json.Marshal(s.snapshot)
	for _, secret := range []string{"health_url", "HealthURL", "legacy_app", root} {
		if strings.Contains(string(raw), secret) {
			t.Fatalf("private metadata leaked: %s", secret)
		}
	}
}
