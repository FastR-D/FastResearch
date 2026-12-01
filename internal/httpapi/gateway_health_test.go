package httpapi

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestPublicHealthContract(t *testing.T) {
	for _, tc := range []struct {
		name, response string
		upstream, want int
	}{
		{"boolean", `{"ok":true,"internal":"hidden"}`, 200, 200},
		{"ready", `{"ready":true}`, 200, 200},
		{"status", `{"status":"healthy"}`, 200, 200},
		{"unready", `{"ok":false}`, 200, 503},
		{"upstream failure", `{"ok":true}`, 500, 503},
		{"invalid response", `<html>`, 200, 503},
	} {
		t.Run(tc.name, func(t *testing.T) {
			upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if r.Header.Get("Authorization") != "" || r.Header.Get("Cookie") != "" || r.Header.Get("Origin") != "" {
					t.Error("received browser credentials or origin")
				}
				w.WriteHeader(tc.upstream)
				_, _ = w.Write([]byte(tc.response))
			}))
			defer upstream.Close()
			req := httptest.NewRequest(http.MethodGet, "https://fastlabs.fastrd.io/healthz", nil)
			req.Header.Set("Origin", "https://fastrd.io")
			req.Header.Set("Authorization", "Bearer test")
			req.AddCookie(&http.Cookie{Name: "test", Value: "cookie"})
			res := httptest.NewRecorder()
			serveGatewayHealth(res, req, upstream.URL)
			body := `{"ok":false}` + "\n"
			if tc.want == 200 {
				body = `{"ok":true}` + "\n"
			}
			if res.Code != tc.want || res.Body.String() != body || res.Header().Get("Access-Control-Allow-Origin") != "*" {
				t.Fatalf("unexpected health contract: %d %#v %s", res.Code, res.Header(), res.Body)
			}
		})
	}
}
