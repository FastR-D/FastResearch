package status

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"time"
)

type hostStatus struct {
	Active  map[string]map[string]json.RawMessage `json:"active"`
	History []map[string]json.RawMessage          `json:"history"`
}

func onAgentHost(app string) bool {
	return app == "agenthost" || app == "fastharness"
}

func (s *Service) fetchAgentHost(ctx context.Context) (hostStatus, error) {
	ctx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, s.config.AgentHostStatusURL, nil)
	if err != nil {
		return hostStatus{}, err
	}
	res, err := s.client.Do(req)
	if err != nil {
		return hostStatus{}, err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return hostStatus{}, fmt.Errorf("AgentHost status returned HTTP %d", res.StatusCode)
	}
	const limit = 256 << 10
	body, err := io.ReadAll(io.LimitReader(res.Body, limit+1))
	if err != nil {
		return hostStatus{}, err
	}
	var payload hostStatus
	if len(body) > limit || json.Unmarshal(body, &payload) != nil || payload.Active == nil || payload.History == nil {
		return hostStatus{}, fmt.Errorf("invalid AgentHost deployment status response")
	}
	return payload, nil
}
