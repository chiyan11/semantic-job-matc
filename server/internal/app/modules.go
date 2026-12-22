package app

import (
	"github.com/gin-gonic/gin"

	"semantic-job-matc/server/internal/handler"
	"semantic-job-matc/server/internal/middleware"
	"semantic-job-matc/server/internal/service"
)

// RouteModule is the extension point for backend modules. To add a new module:
//  1. implement handlers in internal/handler/<module>.go with Name() and RegisterRoutes();
//  2. add the corresponding service and repository methods;
//  3. append the handler to buildModules below.
type RouteModule interface {
	Name() string
	RegisterRoutes(api *gin.RouterGroup, mw *middleware.Manager)
}

// buildModules returns every route module mounted under /api.
func buildModules(svcs *service.Services) []RouteModule {
	return []RouteModule{
		handler.NewAuthHandler(svcs.Auth, svcs.Audit),
		handler.NewJobHandler(svcs.Jobs, svcs.Audit),
		handler.NewIntentHandler(svcs.Intents, svcs.Audit),
		handler.NewContentHandler(svcs.Content, svcs.Audit),
		handler.NewFavoriteHandler(svcs.Favorites),
		handler.NewAdminHandler(svcs.Admin, svcs.Jobs, svcs.Audit),
	}
}
