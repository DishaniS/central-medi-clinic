"""Runtime policy, with a secretless path for the native collectstatic command."""
import sys

if len(sys.argv) > 1 and sys.argv[1] == "collectstatic":
    # Explicit management command only, never selected by WSGI request handling.
    # The Vercel native STATIC_ROOT shim may import this module during collection.
    from .build_static import *  # noqa: F403
    STORAGES["staticfiles"]["BACKEND"] = "django.contrib.staticfiles.storage.ManifestStaticFilesStorage"
else:
    from .vercel_runtime import *  # noqa: F403
