package httpapi

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/FastR-D/FastResearch/internal/config"
	"github.com/FastR-D/FastResearch/internal/status"
	"github.com/FastR-D/FastResearch/internal/store"
)

type fakeStatus struct{ force bool }

func (f *fakeStatus) Overview(_ context.Context, force bool) status.Overview {
	f.force = force
	return status.Overview{RefreshedAt: "2026-11-29T00:00:00Z", Projects: []status.Project{{App: status.App{ID: "fastresearch", HealthURL: "https://fastrd.io/healthz"}}}, History: []status.Event{}}
}
func TestStatusOverviewPublicAndSPA(t *testing.T) {
	root := t.TempDir()
	if err := os.WriteFile(filepath.Join(root, "index.html"), []byte("<html>Status SPA</html>"), 0600); err != nil {
		t.Fatal(err)
	}
	accounts, err := store.Open(filepath.Join(root, "status-test.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { accounts.Close() })
	server := New(config.Config{StaticDir: root, GitHubToken: "never-expose-this"}, accounts, nil, nil, nil)
	fake := &fakeStatus{}
	server.Status = fake
	for _, query := range []string{"", "?refresh=1", "?refresh=0"} {
		res := httptest.NewRecorder()
		server.ServeHTTP(res, httptest.NewRequest(http.MethodGet, "/api/status/overview"+query, nil))
		if res.Code != 200 || fake.force != (query == "?refresh=1") || res.Header().Get("Cache-Control") != "no-store" {
			t.Fatalf("handler: %d %s", res.Code, res.Body)
		}
		var payload status.Overview
		if err := json.Unmarshal(res.Body.Bytes(), &payload); err != nil || len(payload.Projects) != 1 || payload.History == nil {
			t.Fatalf("payload: %s", res.Body)
		}
		if strings.Contains(res.Body.String(), "never-expose-this") {
			t.Fatal("token exposed")
		}
	}
	res := httptest.NewRecorder()
	server.ServeHTTP(res, httptest.NewRequest(http.MethodPost, "/api/status/overview", nil))
	if res.Code == 200 {
		t.Fatal("status endpoint allowed mutation")
	}
	res = httptest.NewRecorder()
	server.ServeHTTP(res, httptest.NewRequest(http.MethodGet, "/api/admin/deployments", nil))
	if res.Code != http.StatusUnauthorized {
		t.Fatalf("anonymous deployment tab API returned %d", res.Code)
	}
	for _, path := range []string{"/status", "/status/", "/workspace?view=status", "/workspace?view=deployments"} {
		res := httptest.NewRecorder()
		server.ServeHTTP(res, httptest.NewRequest(http.MethodGet, path, nil))
		if res.Code != 200 || !strings.Contains(res.Body.String(), "Status SPA") {
			t.Fatalf("SPA %s: %d %s", path, res.Code, res.Body)
		}
	}
}
