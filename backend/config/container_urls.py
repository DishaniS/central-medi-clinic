"""Only known React routes receive the shell; reserved paths never fall back."""
from django.conf import settings
from django.http import FileResponse, Http404, JsonResponse
from django.urls import re_path
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_safe
from django.views.defaults import page_not_found

from .urls import urlpatterns as api_and_admin_patterns


@never_cache
@require_safe
def frontend(request):
    index = settings.FRONTEND_DIST / "index.html"
    try:
        handle = index.open("rb")
    except FileNotFoundError:
        raise Http404 from None
    return FileResponse(handle, content_type="text/html; charset=utf-8")


def not_found(request, exception):
    if request.path == "/api" or request.path.startswith("/api/"):
        return JsonResponse(
            {"detail": "Not found.", "code": "not_found"}, status=404
        )
    return page_not_found(request, exception)


urlpatterns = [
    *api_and_admin_patterns,
    re_path(
        r"^(?:|login/?|items/?|items/new/?|items/[1-9][0-9]*/edit/?|"
        r"items/archived/?|expiry-alerts/?)$",
        frontend,
    ),
]
handler404 = not_found
handler500 = "config.errors.server_error"
