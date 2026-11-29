package httpapi

import (
	"math"
	"net/http"
	"regexp"

	"github.com/FastR-D/FastResearch/internal/store"
	"github.com/FastR-D/FastResearch/internal/telemetry"
)

var telemetryModule = regexp.MustCompile(`^[a-z0-9._-]{1,64}$`)

func (a *Server) reportActivity(p *principal, module, metric string, value int64, resource string) {
	// Only a verified CAS subject may be attributed to provider telemetry.
	if p.Session.Source != "fastcas" {
		return
	}
	a.Telemetry.Emit(telemetry.Event{Subject: p.Session.Subject, Module: module, MetricType: metric, Value: value, ResourceID: resource})
}
func (a *Server) analyticsRoutes() {
	a.endpoint("GET /api/analytics/overview", func(w http.ResponseWriter, r *http.Request) error {
		p, err := a.member(r, false)
		if err != nil {
			return err
		}
		q := r.URL.Query()
		rangeStr := q.Get("range")
		if rangeStr == "" {
			rangeStr = "30d"
		}
		if rangeStr != "7d" && rangeStr != "30d" && rangeStr != "90d" {
			return fail(400, "时间范围无效")
		}
		if scope := q.Get("scope"); scope != "" && scope != "me" && scope != "all" {
			return fail(400, "数据范围无效")
		}
		canViewAll := p.Session.Role == "admin"
		scope := "me"
		if q.Get("scope") == "all" && canViewAll {
			scope = "all"
		}
		result := store.Object{"configured": false, "scope": scope, "canViewAll": canViewAll}
		if !a.Telemetry.Configured() {
			write(w, 200, result)
			return nil
		}
		subject := ""
		if scope == "me" {
			subject, err = a.activitySubject(r.Context(), p)
			// Never send an empty personal subject: FastCAS treats it as org-wide.
			if err != nil || subject == "" {
				write(w, 200, result)
				return nil
			}
		}
		overview, err := a.Telemetry.Overview(r.Context(), rangeStr, q.Get("client_id"), subject)
		if err == nil {
			result["configured"] = true
			result["overview"] = overview
		}
		write(w, 200, result)
		return nil
	})
	a.endpoint("POST /api/telemetry/activity", func(w http.ResponseWriter, r *http.Request) error {
		p, err := a.member(r, false)
		if err != nil {
			return err
		}
		b, err := body(r)
		if err != nil {
			return err
		}
		value, ok := b["value"].(float64)
		if b["metric_type"] != "active_seconds" || !ok || value < 1 || value > 300 || math.Trunc(value) != value {
			return fail(400, "仅支持 1 到 300 秒的使用时长")
		}
		module := store.String(b["module"])
		if module == "" {
			module = "workspace"
		}
		if !telemetryModule.MatchString(module) {
			return fail(400, "模块名称无效")
		}
		a.reportActivity(p, module, "active_seconds", int64(value), "")
		write(w, http.StatusAccepted, store.Object{"ok": true})
		return nil
	})
}
