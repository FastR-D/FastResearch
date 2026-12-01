package httpapi

import (
	"context"
	"net/http"

	"github.com/FastR-D/FastResearch/internal/status"
)

type statusProvider interface {
	Overview(context.Context, bool) status.Overview
}

func (a *Server) statusRoutes() {
	overview := func(w http.ResponseWriter, r *http.Request) error {
		write(w, http.StatusOK, a.Status.Overview(r.Context(), r.URL.Query().Get("refresh") == "1"))
		return nil
	}
	a.endpoint("GET /api/status/overview", overview)
	a.endpoint("GET /api/admin/deployments", func(w http.ResponseWriter, r *http.Request) error {
		if _, err := a.member(r, true); err != nil {
			return err
		}
		return overview(w, r)
	})
}
