"""Opt-in consolidated deployment; normal local settings remain unchanged."""
from django.core.exceptions import ImproperlyConfigured

from .settings import *  # noqa: F403
from .container_security import immutable_asset, static_headers

if DEBUG:  # noqa: F405
    raise ImproperlyConfigured("Container deployment requires DEBUG=False.")

FRONTEND_DIST = BASE_DIR.parent / "frontend-dist"  # noqa: F405
STATIC_URL = "/static/"
ROOT_URLCONF = "config.container_urls"
MIDDLEWARE = [
    MIDDLEWARE[0],  # noqa: F405 - keep HTTPS enforcement outside static serving
    "config.container_security.ContainerHeadersMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    *MIDDLEWARE[1:],  # noqa: F405
]
STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    "staticfiles": {
        "BACKEND": "whitenoise.storage.CompressedManifestStaticFilesStorage"
    },
}
WHITENOISE_ROOT = FRONTEND_DIST
WHITENOISE_AUTOREFRESH = False
WHITENOISE_USE_FINDERS = False
WHITENOISE_ADD_HEADERS_FUNCTION = static_headers
WHITENOISE_IMMUTABLE_FILE_TEST = immutable_asset
WHITENOISE_ALLOW_ALL_ORIGINS = False
# A single sync worker does not need persistent connections or a connection pool.
DATABASES["default"]["CONN_MAX_AGE"] = 0  # noqa: F405
