"""Response policy for the opt-in single-origin container."""
import re

CSP = (
    "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
    "img-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'self'; "
    "form-action 'self'; frame-ancestors 'none'; object-src 'none'; "
    "upgrade-insecure-requests"
)


def immutable_asset(path, url):
    return bool(
        re.search(r"/assets/[^/]+-[A-Za-z0-9_-]{8,}\.[^/]+$", url)
        or re.search(r"\.[0-9a-f]{12}\.", url)
    )


def static_headers(headers, path, url):
    if url == "/index.html":
        headers["Cache-Control"] = "no-cache"


class ContainerHeadersMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        response["Content-Security-Policy"] = CSP
        response["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
        response["X-Content-Type-Options"] = "nosniff"
        response["X-Frame-Options"] = "DENY"
        response["Referrer-Policy"] = "same-origin"
        if request.path == "/api" or request.path.startswith("/api/"):
            response["Cache-Control"] = "private, no-store"
        return response
