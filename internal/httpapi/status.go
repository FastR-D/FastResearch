package httpapi

import (
	"context"
	"github.com/FastR-D/FastResearch/internal/status"
	"net/http"
)

type statusProvider interface {
	Overview(context.Context, bool) status.Overview
}

func (a *Server) statusRoutes() {
	a.endpoint("GET /api/status/overview", func(w http.ResponseWriter, r *http.Request) error {
		write(w, http.StatusOK, a.Status.Overview(r.Context(), r.URL.Query().Get("refresh") == "1"))
		return nil
	})
}
