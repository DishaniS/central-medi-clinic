"""Native Vercel Django runtime; never used by normal local development."""
from django.core.exceptions import ImproperlyConfigured
from .settings import *  # noqa: F403

if DEBUG or AUTH_RATE_LIMIT_MODE != "postgres":  # noqa: F405
    raise ImproperlyConfigured("Vercel requires DEBUG=False and AUTH_RATE_LIMIT_MODE=postgres.")
if AUTH_CLIENT_IP_SOURCE != "vercel" or not env.bool("TRUST_PROXY_HTTPS", default=False):
    raise ImproperlyConfigured("Vercel requires its verified IP and HTTPS forwarding boundary.")
if TRUSTED_PROXY_IPS or SESSION_COOKIE_AGE != 43200:  # noqa: F405
    raise ImproperlyConfigured("Vercel requires no alternate IP proxies and absolute 12-hour sessions.")

database = DATABASES["default"]  # noqa: F405
options = database.setdefault("OPTIONS", {})
if options.get("sslmode") != "verify-full":
    raise ImproperlyConfigured("Vercel DATABASE_URL must require sslmode=verify-full.")
if options.get("sslrootcert") != "system":
    raise ImproperlyConfigured("Vercel DATABASE_URL must use sslrootcert=system.")
if not 2 <= AUTH_RATE_LIMIT_MAX_ROWS <= 100000:  # noqa: F405
    raise ImproperlyConfigured("AUTH_RATE_LIMIT_MAX_ROWS must be between 2 and 100000.")
if min(LOGIN_FAILURE_LIMIT, LOGIN_CLIENT_FAILURE_LIMIT, LOGIN_FAILURE_WINDOW_SECONDS) < 1:
    raise ImproperlyConfigured("Login thresholds and window must be positive.")
database["CONN_MAX_AGE"] = 0
database["CONN_HEALTH_CHECKS"] = True
database["DISABLE_SERVER_SIDE_CURSORS"] = True
options.update(prepare_threshold=None, connect_timeout=10)
STATIC_URL = "/static/"
ROOT_URLCONF = "config.vercel_urls"
STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.ManifestStaticFilesStorage"},
}
MIDDLEWARE = ["config.vercel_security.PrivateApiMiddleware", *MIDDLEWARE]
