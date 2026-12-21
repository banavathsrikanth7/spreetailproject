from django.contrib import admin
from django.http import JsonResponse
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView


def health_view(_request):
    return JsonResponse({"status": "ok", "service": "spreetail-api", "version": "2.0.0"})


urlpatterns = [
    path("health/", health_view, name="health"),
    path("admin/", admin.site.urls),
    # OpenAPI / Swagger UI
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path("api/docs/", SpectacularSwaggerView.as_view(url_name="schema"), name="swagger-ui"),
    # Versioned REST API
    path("api/v1/auth/", include("apps.accounts.urls")),
    path("api/v1/groups/", include("apps.groups.urls")),
    path("api/v1/expenses/", include("apps.expenses.urls")),
    path("api/v1/balances/", include("apps.balances.urls")),
    path("api/v1/settlements/", include("apps.settlements.urls")),
    path("api/v1/chat/", include("apps.chat.urls")),
    path("api/v1/notifications/", include("apps.notifications.urls")),
    path("api/v1/analytics/", include("apps.analytics.urls")),
]
