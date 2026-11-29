package httpapi

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/FastR-D/FastResearch/internal/integrations"
)

func TestAgentHostConsoleEntry(t *testing.T) {
	for _, tc := range []struct {
		name, publicURL, viteURL, serviceURL, target string
	}{
		{name: "default", target: "https://agenthost.fastrd.io/"},
		{name: "public URL wins", publicURL: "https://console.example.test/agenthost/", viteURL: "https://build.example.test/", serviceURL: "http://127.0.0.1:8080", target: "https://console.example.test/agenthost/"},
		{name: "build URL", viteURL: "https://build.example.test/", serviceURL: "http://127.0.0.1:8080", target: "https://build.example.test/"},
		{name: "local service", serviceURL: "http://127.0.0.1:8080", target: "http://127.0.0.1:8080"},
		{name: "invalid URL disables launch", publicURL: "javascript:alert(1)"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Setenv("AGENTHOST_PUBLIC_URL", tc.publicURL)
			t.Setenv("VITE_AGENTHOST_URL", tc.viteURL)
			t.Setenv("AGENTHOST_URL", tc.serviceURL)
			t.Setenv("AGENTHOST_WORKSPACE_PATH", "")
			t.Setenv("AGENTHOST_REGISTER_URL", "")
			a := &Server{mux: http.NewServeMux()}
			a.workspaceRoutes()
			catalog := httptest.NewRecorder()
			a.mux.ServeHTTP(catalog, httptest.NewRequest("GET", "/api/workspace/apps", nil))
			var data struct {
				Apps []integrations.App `json:"apps"`
			}
			if err := json.Unmarshal(catalog.Body.Bytes(), &data); err != nil {
				t.Fatal(err)
			}
			var found *integrations.App
			for i := range data.Apps {
				if data.Apps[i].ID == "agenthost" {
					found = &data.Apps[i]
				}
			}
			if found == nil || found.Name != "AgentHost" || found.Auth != "direct" || (len(found.Capabilities) != 1 || found.Capabilities[0] != "activity") || found.Configured != (tc.target != "") {
				t.Fatalf("unexpected AgentHost catalog entry: %+v", found)
			}
			launch := httptest.NewRecorder()
			a.mux.ServeHTTP(launch, httptest.NewRequest("GET", "/api/workspace/apps/agenthost/launch?next=https://other.test&token=untrusted", nil))
			if tc.target == "" {
				if launch.Code != http.StatusServiceUnavailable || found.LaunchPath != nil {
					t.Fatalf("invalid configuration exposed a launch: %d, %+v", launch.Code, found)
				}
				return
			}
			if found.LaunchPath == nil || *found.LaunchPath != "/api/workspace/apps/agenthost/launch" {
				t.Fatalf("missing launch path: %+v", found)
			}
			if launch.Code != http.StatusFound || launch.Header().Get("Location") != tc.target || launch.Header().Get("Cache-Control") != "no-store" {
				t.Fatalf("unexpected console redirect: %d %v", launch.Code, launch.Header())
			}
		})
	}
}
