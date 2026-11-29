package httpapi

import (
	"encoding/json"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"net/url"
	"testing"
	"time"

	"github.com/FastR-D/FastResearch/internal/config"
	"github.com/FastR-D/FastResearch/internal/store"
	"github.com/FastR-D/FastResearch/internal/telemetry"
)

func TestCASAppLaunchRequiresValidSession(t *testing.T) {
	a, server, _ := setup(t)
	t.Setenv("FASTPPT_PUBLIC_URL", "https://ppt.example.test")
	t.Setenv("FASTPPT_CAS_LOGIN_URL", "")
	const launch = "/api/workspace/apps/fast-ppt/launch"
	client := &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	for _, token := range []string{"", "invalid-session", "expired-session"} {
		t.Run(token, func(t *testing.T) {
			if token == "expired-session" {
				if err := a.Store.PutSession(token, &store.Session{ExpiresAt: time.Now().Add(-time.Hour).UnixMilli()}); err != nil {
					t.Fatal(err)
				}
			}
			req, _ := http.NewRequest("GET", server.URL+launch, nil)
			if token != "" {
				req.AddCookie(&http.Cookie{Name: a.Config.CookieName, Value: token})
			}
			res, err := client.Do(req)
			if err != nil {
				t.Fatal(err)
			}
			defer res.Body.Close()
			want := "/api/auth/fastcas/login?" + url.Values{"returnTo": {launch}}.Encode()
			if res.StatusCode != http.StatusFound || res.Header.Get("Location") != want || res.Header.Get("Cache-Control") != "no-store" {
				t.Fatalf("unauthenticated launch: %d %v", res.StatusCode, res.Header)
			}
		})
	}
	client = login(t, server)
	client.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	res, err := client.Get(server.URL + launch)
	if err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	if res.StatusCode != http.StatusFound || res.Header.Get("Location") != "https://ppt.example.test/api/auth/fastcas/login?returnTo=%2Fpanel" {
		t.Fatalf("authenticated launch: %d %v", res.StatusCode, res.Header)
	}
	// Without central CAS configured, retain the child application's login flow.
	a.CAS.Client = nil
	guest := &http.Client{CheckRedirect: client.CheckRedirect}
	res, err = guest.Get(server.URL + launch)
	if err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	if res.StatusCode != http.StatusFound || res.Header.Get("Location") != "https://ppt.example.test/api/auth/fastcas/login?returnTo=%2Fpanel" {
		t.Fatalf("CAS-disabled launch: %d %v", res.StatusCode, res.Header)
	}
}

func TestCASLoginReturnsToAppAndRecordsOneLaunch(t *testing.T) {
	a, server, _ := setup(t)
	t.Setenv("FASTPPT_PUBLIC_URL", "https://ppt.example.test")
	t.Setenv("FASTPPT_CAS_LOGIN_URL", "")
	const launch = "/api/workspace/apps/fast-ppt/launch"
	batches := make(chan []telemetry.Event, 4)
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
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
	jar, _ := cookiejar.New(nil)
	sawCallback := false
	client := &http.Client{Jar: jar, Timeout: 5 * time.Second, CheckRedirect: func(req *http.Request, via []*http.Request) error {
		if via[len(via)-1].URL.Path == "/api/auth/fastcas/callback" {
			sawCallback = true
			if req.URL.RequestURI() != launch {
				t.Errorf("callback lost launch destination: %s", req.URL)
			}
		}
		if req.URL.Host == "ppt.example.test" {
			return http.ErrUseLastResponse
		}
		return nil
	}}
	res, err := client.Get(server.URL + launch)
	if err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	if !sawCallback || res.StatusCode != http.StatusFound || res.Header.Get("Location") != "https://ppt.example.test/api/auth/fastcas/login?returnTo=%2Fpanel" {
		t.Fatalf("login-to-app flow: callback=%v status=%d headers=%v", sawCallback, res.StatusCode, res.Header)
	}
	a.Telemetry.Close()
	var events []telemetry.Event
	for len(batches) > 0 {
		events = append(events, (<-batches)...)
	}
	if len(events) != 1 || events[0].MetricType != "app_launches" || events[0].ResourceID != "fast-ppt" || events[0].Subject != "central-user" || events[0].Value != 1 {
		t.Fatalf("expected one authenticated app launch: %+v", events)
	}
}
