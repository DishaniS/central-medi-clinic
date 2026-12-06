from rest_framework.exceptions import NotAuthenticated, PermissionDenied
from rest_framework.views import exception_handler


def api_exception_handler(exc, context):
    response = exception_handler(exc, context)
    if response is not None:
        if isinstance(exc, NotAuthenticated):
            code = "authentication_required"
        elif isinstance(exc, PermissionDenied) and str(exc.detail).startswith("CSRF Failed:"):
            code = "csrf_failed"
        else:
            code = getattr(exc, "default_code", "request_failed")
        if isinstance(response.data, dict):
            response.data["code"] = code
        else:
            response.data = {"detail": response.data, "code": code}
    return response
