"""CI-only isolated SQLite settings; never point CI at a clinic database."""
import os

from django.core.exceptions import ImproperlyConfigured

if os.environ.get("CI") != "true":
    raise ImproperlyConfigured("config.ci requires the explicit CI=true environment.")

from .settings import *  # noqa: E402,F403

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.sqlite3",
        "NAME": ":memory:",
        "TEST": {"NAME": ":memory:"},
    }
}
