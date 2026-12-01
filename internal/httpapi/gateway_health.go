package httpapi

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"os/exec"
	"time"
)

var healthClient = &http.Client{
	Timeout:       2 * time.Second,
	CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
}

func writeHealth(w http.ResponseWriter, ready bool) {
	status := http.StatusOK
	if !ready {
		status = http.StatusServiceUnavailable
	}
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.Header().Del("Access-Control-Allow-Credentials")
	w.Header().Set("Cache-Control", "no-store")
	write(w, status, map[string]bool{"ok": ready})
}

func serveGatewayHealth(w http.ResponseWriter, r *http.Request, endpoint string) {
	req, err := http.NewRequestWithContext(r.Context(), http.MethodGet, endpoint, nil)
	if err != nil {
		writeHealth(w, false)
		return
	}
	res, err := healthClient.Do(req)
	if err != nil {
		writeHealth(w, false)
		return
	}
	defer res.Body.Close()
	var body map[string]any
	if res.StatusCode != http.StatusOK || json.NewDecoder(io.LimitReader(res.Body, 8192)).Decode(&body) != nil {
		writeHealth(w, false)
		return
	}
	state, _ := body["status"].(string)
	writeHealth(w, body["ok"] == true || body["ready"] == true || state == "ok" || state == "healthy" || state == "ready")
}

func serveInsightHealth(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), time.Second)
	defer cancel()
	err := exec.CommandContext(ctx, "systemctl", "--user", "is-active", "--quiet", "fastinsight-feishu.service").Run()
	writeHealth(w, err == nil)
}
