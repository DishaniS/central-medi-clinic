import os
import subprocess
import sys
from pathlib import Path
from django.test import SimpleTestCase, override_settings
from django.test import Client


class VercelConfigurationTests(SimpleTestCase):
    def probe(self, **changes):
        values = {
            **os.environ,
            "DJANGO_SETTINGS_MODULE": "config.vercel",
            "SECRET_KEY": "isolated-policy-test-aB3!?xY7" * 4,
            "DEBUG": "False",
            "ALLOWED_HOSTS": "test-only.vercel.app",
            "CSRF_TRUSTED_ORIGINS": "https://frontend-test-only.vercel.app",
            "CORS_ALLOWED_ORIGINS": "",
            "DATABASE_URL": "postgresql://test:test@database.invalid/test?sslmode=verify-full&sslrootcert=system",
            "AUTH_RATE_LIMIT_MODE": "postgres",
            "AUTH_CLIENT_IP_SOURCE": "vercel",
            "TRUST_PROXY_HTTPS": "True",
            "TRUSTED_PROXY_IPS": "",
            "SESSION_DURATION_SECONDS": "43200",
            "AUTH_RATE_LIMIT_MAX_ROWS": "10000",
        }
        values.update(changes)
        return subprocess.run([sys.executable, "-c", "from django.conf import settings as s; "
            "assert s.DATABASES['default']['CONN_MAX_AGE'] == 0; "
            "assert s.DATABASES['default']['DISABLE_SERVER_SIDE_CURSORS']; "
            "assert s.DATABASES['default']['OPTIONS']['prepare_threshold'] is None; "
            "assert s.SESSION_COOKIE_SECURE and s.CSRF_COOKIE_SECURE; "
            "assert s.SESSION_COOKIE_HTTPONLY and s.CSRF_COOKIE_HTTPONLY; "
            "assert s.SECURE_PROXY_SSL_HEADER == ('HTTP_X_FORWARDED_PROTO', 'https')"],
            cwd=Path(__file__).resolve().parent.parent, env=values, capture_output=True, timeout=30)

    def test_pooled_runtime_policy_loads_without_connecting_to_database(self):
        result = self.probe()
        self.assertEqual(result.returncode, 0, result.stderr.decode())

    def test_unsafe_hosted_configuration_is_rejected(self):
        for changes in [
            {"DEBUG": "True"}, {"AUTH_RATE_LIMIT_MODE": "single-process"},
            {"AUTH_CLIENT_IP_SOURCE": "peer"}, {"TRUST_PROXY_HTTPS": "False"},
            {"TRUSTED_PROXY_IPS": "127.0.0.1"}, {"SESSION_DURATION_SECONDS": "3600"},
            {"AUTH_RATE_LIMIT_MAX_ROWS": "1"},
            {"DATABASE_URL": "postgresql://test:test@database.invalid/test?sslmode=require"},
        ]:
            with self.subTest(changes=list(changes)):
                self.assertNotEqual(self.probe(**changes).returncode, 0)

    @override_settings(ROOT_URLCONF="config.vercel_urls",
                       MIDDLEWARE=["config.vercel_security.PrivateApiMiddleware"])
    def test_unknown_api_stays_json_and_private(self):
        response = Client().get("/api/does-not-exist/")
        self.assertEqual(response.status_code, 404)
        self.assertEqual(response.json()["code"], "not_found")
        self.assertEqual(response["Cache-Control"], "private, no-store")

    def test_native_collection_settings_need_no_secret_or_database(self):
        code = ("import os, sys; os.environ.pop('SECRET_KEY',None); "
                "os.environ.pop('DATABASE_URL',None); sys.argv=['manage.py','collectstatic']; "
                "from config import vercel as s; "
                "assert s.DATABASES['default']['ENGINE']=='django.db.backends.dummy'; "
                "assert s.STATIC_URL=='/static/'; "
                "assert s.STORAGES['staticfiles']['BACKEND'].endswith('ManifestStaticFilesStorage')")
        result = subprocess.run([sys.executable, "-c", code], capture_output=True, timeout=30)
        self.assertEqual(result.returncode, 0, result.stderr.decode())

    @override_settings(MIDDLEWARE=["config.vercel_security.PrivateApiMiddleware",
                                   "django.middleware.security.SecurityMiddleware"],
                       SECURE_SSL_REDIRECT=True)
    def test_api_redirects_and_errors_are_private(self):
        client = Client()
        for path in ("/api/health/", "/api/missing/", "/admin/"):
            response = client.get(path)
            self.assertEqual(response.status_code, 301)
            self.assertEqual(response["Cache-Control"], "private, no-store")
            self.assertEqual(response["Vercel-CDN-Cache-Control"], "no-store")
