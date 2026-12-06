from django.http import JsonResponse
from django.urls import re_path
from .urls import urlpatterns as base_patterns


def missing_api(request):
    return JsonResponse({"detail": "Not found.", "code": "not_found"}, status=404)


urlpatterns = [*base_patterns, re_path(r"^api/.*$", missing_api)]
handler500 = "config.errors.server_error"
