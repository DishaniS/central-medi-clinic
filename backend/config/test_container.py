"""Routing/static policy tests without changing normal development settings."""
from pathlib import Path
from tempfile import TemporaryDirectory
import importlib
import shutil

from django.conf import settings
from django.contrib.staticfiles import finders
from django.test import SimpleTestCase, override_settings

from .container_security import CSP, immutable_asset, static_headers


class ContainerServingTests(SimpleTestCase):
    def setUp(self):
        temporary = TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.frontend = self.root / "frontend"
        self.static = self.root / "static"
        (self.frontend / "assets").mkdir(parents=True)
        (self.static / "admin/css").mkdir(parents=True)
        (self.frontend / "index.html").write_text(
            '<!doctype html><div id="root">compiled shell</div>', encoding="utf-8"
        )
        (self.frontend / "assets/app-abcdefgh.js").write_text("export {}; ")
        (self.frontend / "assets/app-abcdefgh.css").write_text("body{margin:0}")
        logo = settings.BASE_DIR.parent / "frontend/src/assets/clinic-logo.png"
        # Container builds retain only the compiled logo; Windows uses the source.
        if not logo.exists():
            logo = next((settings.BASE_DIR.parent / "frontend-dist/assets").glob("clinic-logo-*.png"))
        shutil.copyfile(logo, self.frontend / "assets/clinic-logo-abcdefgh.png")
        shutil.copyfile(finders.find("admin/css/base.css"), self.static / "admin/css/base.css")
        override = override_settings(
            DEBUG=False,
            ALLOWED_HOSTS=["testserver"],
            ROOT_URLCONF="config.container_urls",
            FRONTEND_DIST=self.frontend,
            STATIC_URL="/static/",
            STATIC_ROOT=self.static,
            WHITENOISE_ROOT=self.frontend,
            WHITENOISE_AUTOREFRESH=False,
            WHITENOISE_USE_FINDERS=False,
            WHITENOISE_ADD_HEADERS_FUNCTION=static_headers,
            WHITENOISE_IMMUTABLE_FILE_TEST=immutable_asset,
            WHITENOISE_ALLOW_ALL_ORIGINS=False,
            STORAGES={
                "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
                "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
            },
            MIDDLEWARE=[
                settings.MIDDLEWARE[0],
                "config.container_security.ContainerHeadersMiddleware",
                "whitenoise.middleware.WhiteNoiseMiddleware",
                *settings.MIDDLEWARE[1:],
            ],
            SECURE_SSL_REDIRECT=True,
            SECURE_PROXY_SSL_HEADER=None,
        )
        override.enable()
        self.addCleanup(override.disable)

    def get(self, path, **kwargs):
        response = self.client.get(path, secure=True, **kwargs)
        self.addCleanup(response.close)
        return response

    def body(self, response):
        return b"".join(response.streaming_content) if response.streaming else response.content

    def test_known_react_deep_links_serve_shell_and_no_cache(self):
        for path in ["/", "/login", "/items", "/items/new", "/items/42/edit", "/items/archived", "/expiry-alerts"]:
            with self.subTest(path=path):
                response = self.get(path)
                self.assertEqual(response.status_code, 200)
                self.assertIn(b"compiled shell", self.body(response))
                self.assertIn("no-store", response["Cache-Control"])

    def test_unknown_api_is_json_404_never_spa(self):
        for path in ["/api/unknown", "/api/assets/missing.js", "/api"]:
            with self.subTest(path=path):
                response = self.get(path)
                self.assertEqual(response.status_code, 404)
                self.assertEqual(response.json()["code"], "not_found")
                self.assertEqual(response["Cache-Control"], "private, no-store")

    def test_missing_admin_static_and_assets_do_not_fall_back(self):
        for path in ["/static/missing.css", "/assets/missing.js", "/unknown"]:
            with self.subTest(path=path):
                response = self.get(path)
                self.assertEqual(response.status_code, 404)
                self.assertNotIn(b"compiled shell", self.body(response))
        admin = self.get("/admin/missing")
        self.assertEqual(admin.status_code, 302)
        self.assertTrue(admin["Location"].startswith("/admin/login/?next="))

    def test_compiled_asset_and_original_logo_mime_types(self):
        for name, mime in [("app-abcdefgh.js", "javascript"), ("app-abcdefgh.css", "text/css"), ("clinic-logo-abcdefgh.png", "image/png")]:
            with self.subTest(name=name):
                response = self.get("/assets/" + name)
                self.assertEqual(response.status_code, 200)
                self.assertIn(mime, response["Content-Type"])
                self.assertTrue(self.body(response))

    def test_hashed_assets_are_immutable_but_index_is_revalidated(self):
        self.assertIn("immutable", self.get("/assets/app-abcdefgh.js")["Cache-Control"])
        self.assertEqual(self.get("/index.html")["Cache-Control"], "no-cache")

    def test_security_headers_cover_static_frontend_and_api(self):
        for path in ["/assets/app-abcdefgh.js", "/", "/api/health/", "/api/missing"]:
            with self.subTest(path=path):
                response = self.get(path)
                self.assertEqual(response["Content-Security-Policy"], CSP)
                self.assertNotIn("script-src 'self' 'unsafe-inline'", CSP)
                self.assertEqual(response["X-Content-Type-Options"], "nosniff")
                self.assertEqual(response["X-Frame-Options"], "DENY")

    def test_admin_login_and_real_admin_css_are_served(self):
        login = self.get("/admin/login/")
        self.assertEqual(login.status_code, 200)
        self.assertNotIn(b"compiled shell", self.body(login))
        css = self.get("/static/admin/css/base.css")
        self.assertEqual(css.status_code, 200)
        self.assertIn("text/css", css["Content-Type"])

    def test_dotfiles_and_backend_paths_are_not_exposed(self):
        for path in ["/.env", "/backend/.env", "/config/settings.py", "/db.sqlite3", "/assets/../.env"]:
            with self.subTest(path=path):
                self.assertEqual(self.get(path).status_code, 404)

    def test_head_and_unsafe_frontend_methods(self):
        response = self.client.head("/items", secure=True)
        self.addCleanup(response.close)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.client.post("/items", secure=True).status_code, 405)

    def test_https_required_and_spoofed_forwarded_scheme_rejected(self):
        response = self.client.get("/items", HTTP_X_FORWARDED_PROTO="https")
        self.assertEqual(response.status_code, 301)
        self.assertEqual(response["Location"], "https://testserver/items")

    def test_missing_compiled_index_is_not_fake_success(self):
        (self.frontend / "index.html").unlink()
        self.assertEqual(self.get("/items").status_code, 404)

    def test_static_collection_settings_need_no_database(self):
        build = importlib.import_module("config.build_static")
        self.assertEqual(build.DATABASES["default"]["ENGINE"], "django.db.backends.dummy")
        self.assertEqual(build.SECRET_KEY, "static-collection-only-not-a-runtime-secret")
