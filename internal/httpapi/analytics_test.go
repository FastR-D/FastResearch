package httpapi

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/FastR-D/FastResearch/internal/config"
	"github.com/FastR-D/FastResearch/internal/store"
	"github.com/FastR-D/FastResearch/internal/telemetry"
)

func TestAnalyticsScopeEnforcement(t *testing.T) {
	for _, tc := range []struct{ role, scope, expected, subject string }{
		{"member", "all", "me", "central-user"}, {"member", "me", "me", "central-user"},
		{"admin", "all", "all", ""}, {"admin", "me", "me", "central-user"}, {"admin", "", "me", "central-user"},
	} {
		t.Run(tc.role+"_"+tc.scope, func(t *testing.T) {
			a, server, provider := setup(t)
			provider.role = tc.role
			var calls atomic.Int32
			upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				calls.Add(1)
				user, secret, ok := r.BasicAuth()
				if !ok || user != "research" || secret != "secret" {
					t.Error("missing Basic Auth")
				}
				q := r.URL.Query()
				if q.Get("subject") != tc.subject || q.Get("range") != "90d" || q.Get("client_id") != "fastwrite" || q.Get("include_analytics") != "true" {
					t.Errorf("unsafe query: %s", r.URL)
				}
				write(w, 200, store.Object{"summary": store.Object{"total_events": 3}})
			}))
			t.Cleanup(upstream.Close)
			a.Telemetry = telemetry.New(config.Config{Issuer: upstream.URL, ClientID: "research", ClientSecret: "secret"})
			client := login(t, server)
			code, result := request(t, client, "GET", server.URL+"/api/analytics/overview?range=90d&scope="+tc.scope+"&client_id=fastwrite&subject=victim", "")
			if code != 200 || result["configured"] != true || result["scope"] != tc.expected || result["canViewAll"] != (tc.role == "admin") || calls.Load() != 1 || object(object(result["overview"])["summary"])["total_events"] != float64(3) {
				t.Fatal(code, result, calls.Load())
			}
		})
	}
}
func TestAnalyticsAuthenticationValidationAndDegradation(t *testing.T) {
	a, server, _ := setup(t)
	for _, path := range []string{"/api/analytics/overview", "/api/telemetry/activity"} {
		method := "GET"
		if strings.Contains(path, "activity") {
			method = "POST"
		}
		if code, _ := request(t, server.Client(), method, server.URL+path, ""); code != 401 {
			t.Fatal("guest accepted", code)
		}
	}
	client := login(t, server)
	for _, query := range []string{"?range=1d", "?scope=someone"} {
		if code, _ := request(t, client, "GET", server.URL+"/api/analytics/overview"+query, ""); code != 400 {
			t.Fatal("invalid query accepted", code)
		}
	}
	a.Telemetry = telemetry.New(config.Config{})
	code, result := request(t, client, "GET", server.URL+"/api/analytics/overview", "")
	if code != 200 || result["configured"] != false || result["overview"] != nil {
		t.Fatal(code, result)
	}
	dead := httptest.NewServer(http.NotFoundHandler())
	dead.Close()
	a.Telemetry = telemetry.New(config.Config{Issuer: dead.URL, ClientID: "research", ClientSecret: "secret"})
	code, result = request(t, client, "GET", server.URL+"/api/analytics/overview", "")
	if code != 200 || result["configured"] != false || strings.Contains(store.JSON(result), "secret") {
		t.Fatal(code, result)
	}
	for _, path := range []string{"/analytics", "/analytics/", "/workspace?view=analytics"} {
		res, err := client.Get(server.URL + path)
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		if res.StatusCode != 200 {
			t.Fatal("missing SPA route", path, res.StatusCode)
		}
	}
}
func TestAnalyticsMissingSubjectNeverRequestsAll(t *testing.T) {
	a, server, _ := setup(t)
	a.Config.LegacyKeys = true
	a.CAS.Config.LegacyKeys = true
	account := &store.Account{ID: "unmapped", KeyID: "key", Content: store.Object{}, Credential: store.Object{"keyHash": store.Hash("personal"), "credentialVersion": 1}}
	if err := a.Store.Save(account); err != nil {
		t.Fatal(err)
	}
	// The existing login client has a cookie jar; replace its CAS session with a key session.
	client := login(t, server)
	if code, _ := request(t, client, "POST", server.URL+"/api/content/unlock", `{"key":"personal"}`); code != 200 {
		t.Fatal(code)
	}
	var calls atomic.Int32
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { calls.Add(1); write(w, 200, store.Object{}) }))
	defer upstream.Close()
	a.Telemetry = telemetry.New(config.Config{Issuer: upstream.URL, ClientID: "research", ClientSecret: "secret"})
	code, result := request(t, client, "GET", server.URL+"/api/analytics/overview?scope=all", "")
	if code != 200 || result["configured"] != false || result["scope"] != "me" || calls.Load() != 0 {
		t.Fatal("empty subject escaped personal scope", code, result, calls.Load())
	}
}
func TestTelemetryActivityAndBusinessEvents(t *testing.T) {
	a, server, _ := setup(t)
	t.Setenv("FASTNEWS_PUBLIC_URL", "https://news.example.test")
	batches := make(chan []telemetry.Event, 10)
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("X-FastCAS-Activity-Aggregation") != "daily" {
			t.Error("missing incremental telemetry header")
		}
		var body struct {
			Events []telemetry.Event `json:"events"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			t.Error(err)
		}
		batches <- body.Events
		write(w, 200, store.Object{"accepted": len(body.Events)})
	}))
	t.Cleanup(upstream.Close)
	a.Telemetry = telemetry.New(config.Config{Issuer: upstream.URL, ClientID: "research", ClientSecret: "secret"})
	t.Cleanup(a.Telemetry.Close)
	client := login(t, server)
	for _, raw := range []string{`{}`, `{"metric_type":"app_launches","value":1}`, `{"metric_type":"active_seconds","value":0}`, `{"metric_type":"active_seconds","value":301}`, `{"metric_type":"active_seconds","value":1.5}`, `{"metric_type":"active_seconds","value":"60"}`, `{"metric_type":"active_seconds","value":60,"module":"bad / module"}`} {
		if code, _ := request(t, client, "POST", server.URL+"/api/telemetry/activity", raw); code != 400 {
			t.Fatal("invalid activity accepted", raw, code)
		}
	}
	for _, raw := range []string{`{"module":"analytics","metric_type":"active_seconds","value":60,"subject":"victim","unit":"bytes"}`, `{"metric_type":"active_seconds","value":1}`, `{"metric_type":"active_seconds","value":300}`} {
		if code, _ := request(t, client, "POST", server.URL+"/api/telemetry/activity", raw); code != 202 {
			t.Fatal(code)
		}
	}
	if code, _ := request(t, client, "POST", server.URL+"/api/workflow", `{"tasks":[{"module":"fast-read","title":"Read a paper"}]}`); code != 201 {
		t.Fatal(code)
	}
	if code, _ := request(t, client, "POST", server.URL+"/api/workflow", `{"tasks":[]}`); code != 400 {
		t.Fatal(code)
	}
	client.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	if code, _ := request(t, client, "GET", server.URL+"/api/workspace/apps/fast-news/launch", ""); code != 302 {
		t.Fatal(code)
	}
	guest := &http.Client{CheckRedirect: client.CheckRedirect}
	if code, _ := request(t, guest, "GET", server.URL+"/api/workspace/apps/fast-news/launch", ""); code != 302 {
		t.Fatal(code)
	}
	a.Telemetry.Close()
	events := []telemetry.Event{}
	for len(batches) > 0 {
		events = append(events, (<-batches)...)
	}
	if len(events) != 5 {
		t.Fatalf("expected three heartbeats, workflow and launch; got %+v", events)
	}
	counts := map[string]int{}
	for _, e := range events {
		if e.Subject != "central-user" {
			t.Fatal("spoofed event subject", e)
		}
		counts[e.MetricType]++
		switch e.MetricType {
		case "active_seconds":
			if e.Unit != "seconds" {
				t.Fatal(e)
			}
		case "app_launches":
			if e.Module != "launcher" || e.ResourceID != "fast-news" || e.Value != 1 {
				t.Fatal(e)
			}
		case "workflow_updates":
			if e.Module != "workflow" || e.Value != 1 {
				t.Fatal(e)
			}
		default:
			t.Fatal("unexpected event", e)
		}
	}
	if counts["active_seconds"] != 3 || counts["workflow_updates"] != 1 || counts["app_launches"] != 1 {
		t.Fatal(counts)
	}
}
