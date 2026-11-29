package identity

import "testing"

func TestWorkspaceReturnTo(t *testing.T) {
	for input, want := range map[string]string{
		"/workspace?tool=agenthost":   "/workspace?tool=agenthost",
		"/workspace?tool=fast-figure": "/workspace?tool=fast-figure",
		"/workspace?tool=fast-ppt":    "/workspace?tool=fast-ppt",
		"/workspace?tool=fast-read":   "/workspace?tool=fast-read",
		"/workspace?view=insight":     "/workspace?view=insight",
		"/workspace?view=admin":       "/workspace?view=admin",
		"/workspace?view=routing":     "/workspace?view=routing",
		"/workspace?view=team&tool=fast-read&fastcas=failed&next=https://other.test": "/workspace?view=team",
		"/api/workspace/apps/fast-ppt/launch":                                        "/api/workspace/apps/fast-ppt/launch",
		"/api/workspace/apps/fast-figure/launch?next=https://other.test#fragment":    "/api/workspace/apps/fast-figure/launch",
		"/api/workspace/apps/agenthost/launch":                                       "/api/workspace/apps/agenthost/launch",
		"/api/workspace/apps/fast-task/launch":                                       "/api/workspace/apps/fast-task/launch",
		"/api/workspace/apps/unknown/launch":                                         "/workspace",
		"/api/workspace/apps/fast-ppt/register":                                      "/workspace",
		"/api/workspace/apps/fast-ppt/launch/extra":                                  "/workspace",
		"/api/workspace/apps/../launch":                                              "/workspace",
		"/api/workspace/apps/fast-ppt%2F..%2Ffast-read/launch":                       "/workspace",
		"/api/workspace/apps/fast-ppt%5Cother/launch":                                "/workspace",
		"https://other.test/api/workspace/apps/fast-ppt/launch":                      "/workspace",
		"//other.test/api/workspace/apps/fast-ppt/launch":                            "/workspace",
		"/workspace?tool=unknown":                                                    "/workspace",
		"https://other.test/workspace?view=team":                                     "/workspace",
		"//other.test/workspace":                                                     "/workspace",
		"/other":                                                                     "/workspace",
		"/workspace/../other":                                                        "/workspace",
		"":                                                                           "/workspace",
	} {
		if got := WorkspaceReturnTo(input); got != want {
			t.Errorf("%q: got %q, want %q", input, got, want)
		}
	}
}
