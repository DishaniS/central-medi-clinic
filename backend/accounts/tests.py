import json
from datetime import timedelta
from unittest.mock import patch

from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.sessions.models import Session
from django.core.cache import cache
from django.test import Client, RequestFactory, TestCase, override_settings
from django.urls import reverse
from django.utils import timezone
from django.utils.crypto import get_random_string

from .throttles import client_address


@override_settings(PASSWORD_HASHERS=["django.contrib.auth.hashers.MD5PasswordHasher"])
class AuthenticationTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.password = get_random_string(32)
        cls.user = get_user_model().objects.create_user(
            username="test-pharmacist", password=cls.password, is_staff=False,
        )
        cls.inactive = get_user_model().objects.create_user(
            username="test-inactive", password=cls.password, is_active=False,
        )

    def setUp(self):
        cache.clear()
        self.client = Client(enforce_csrf_checks=True)

    def csrf(self):
        return self.client.get(reverse("accounts:csrf")).json()["csrfToken"]

    def login(self, username=None, password=None, token=None, **headers):
        return self.client.post(
            reverse("accounts:login"),
            {"username": username or self.user.username, "password": password or self.password},
            content_type="application/json",
            HTTP_X_CSRFTOKEN=token or self.csrf(), **headers,
        )

    def assert_auth_required(self, response):
        self.assertEqual(response.status_code, 403)
        self.assertEqual(response.json()["code"], "authentication_required")

    def test_csrf_is_public_masked_and_sets_cookie_without_session(self):
        response = self.client.get(reverse("accounts:csrf"))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(set(response.json()), {"csrfToken"})
        self.assertEqual(len(response.json()["csrfToken"]), 64)
        cookie = response.cookies[settings.CSRF_COOKIE_NAME]
        self.assertEqual(len(cookie.value), 32)
        self.assertTrue(cookie["httponly"])
        self.assertNotIn(settings.SESSION_COOKIE_NAME, response.cookies)

    def test_login_without_or_with_invalid_csrf_is_rejected(self):
        self.csrf()
        for token in ("", "invalid"):
            with self.subTest(token=token):
                response = self.client.post(reverse("accounts:login"), {}, content_type="application/json", HTTP_X_CSRFTOKEN=token)
                self.assertEqual(response.status_code, 403)
                self.assertEqual(response.json()["code"], "csrf_failed")

    def test_untrusted_login_origin_is_rejected(self):
        response = self.login(HTTP_ORIGIN="https://untrusted.example")
        self.assertEqual(response.status_code, 403)
        self.assertEqual(response.json()["code"], "csrf_failed")

    def test_vite_proxy_origin_is_trusted_with_backend_host(self):
        response = self.login(HTTP_ORIGIN="http://localhost:5173", HTTP_HOST="127.0.0.1:9000")
        self.assertEqual(response.status_code, 200)

    def test_successful_login_returns_only_public_user_and_creates_session(self):
        response = self.login()
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"message": "Login successful.", "user": {"id": self.user.pk, "username": self.user.username}})
        self.assertEqual(int(self.client.session["_auth_user_id"]), self.user.pk)
        cookie = response.cookies[settings.SESSION_COOKIE_NAME]
        self.assertTrue(cookie["httponly"])
        self.assertEqual(cookie["samesite"], "Lax")
        self.assertFalse(cookie["secure"])

    def test_invalid_password_unknown_username_and_inactive_have_identical_error(self):
        responses = [self.login(password="incorrect"), self.login(username="missing-user"), self.login(username=self.inactive.username)]
        for response in responses:
            self.assertEqual(response.status_code, 400)
            self.assertEqual(response.json(), {"detail": "Invalid username or password.", "code": "invalid_credentials"})

    def test_missing_and_blank_credentials_have_field_errors(self):
        for values, field in (({"password": self.password}, "username"), ({"username": self.user.username}, "password"), ({"username": " ", "password": ""}, "username")):
            with self.subTest(values=set(values)):
                response = self.client.post(reverse("accounts:login"), values, content_type="application/json", HTTP_X_CSRFTOKEN=self.csrf())
                self.assertEqual(response.status_code, 400)
                self.assertEqual(response.json()["code"], "validation_error")
                self.assertIn(field, response.json()["errors"])

    def test_password_whitespace_is_not_trimmed(self):
        password = " " + self.password + " "
        self.user.set_password(password)
        self.user.save(update_fields=["password"])
        self.assertEqual(self.login(password=password).status_code, 200)

    def test_invalid_json_or_nonobject_is_a_json_error(self):
        for payload in ("{bad", "[]", "null"):
            with self.subTest(payload=payload):
                response = self.client.post(reverse("accounts:login"), payload, content_type="application/json", HTTP_X_CSRFTOKEN=self.csrf())
                self.assertEqual(response.status_code, 400)
                self.assertEqual(response.json()["code"], "invalid_request")

    def test_session_identifier_rotates_on_login(self):
        session = self.client.session
        session["before_login"] = True
        session.save()
        old_key = session.session_key
        self.assertEqual(self.login().status_code, 200)
        self.assertNotEqual(self.client.session.session_key, old_key)
        self.assertFalse(Session.objects.filter(session_key=old_key).exists())

    def test_session_deadline_is_twelve_hours_from_login_not_sliding(self):
        before = timezone.now()
        self.login()
        session = self.client.session
        deadline = session.get_expiry_date()
        self.assertGreaterEqual(deadline, before + timedelta(seconds=43200))
        self.assertLess(deadline, timezone.now() + timedelta(seconds=43200))
        self.client.get(reverse("accounts:me"))
        self.assertEqual(self.client.session.get_expiry_date(), deadline)
        # Even a later explicit session modification retains the absolute deadline.
        with patch("django.utils.timezone.now", return_value=before + timedelta(hours=1)):
            session["metadata"] = True
            session.save()
            self.assertEqual(session.get_expiry_date(), deadline)

    @override_settings(SESSION_COOKIE_AGE=60)
    def test_session_duration_is_configurable(self):
        self.login()
        seconds = self.client.session.get_expiry_age()
        self.assertTrue(58 <= seconds <= 60)

    def test_csrf_rotation_requires_refreshed_token(self):
        old_token = self.csrf()
        old_cookie = self.client.cookies[settings.CSRF_COOKIE_NAME].value
        self.assertEqual(self.login(token=old_token).status_code, 200)
        self.assertNotEqual(self.client.cookies[settings.CSRF_COOKIE_NAME].value, old_cookie)
        response = self.client.post(reverse("accounts:logout"), HTTP_X_CSRFTOKEN=old_token)
        self.assertEqual(response.status_code, 403)
        self.assertEqual(response.json()["code"], "csrf_failed")
        self.assertEqual(self.client.get(reverse("accounts:me")).status_code, 200)
        self.assertEqual(self.client.post(reverse("accounts:logout"), HTTP_X_CSRFTOKEN=self.csrf()).status_code, 200)

    def test_current_user_returns_only_id_and_username(self):
        self.login()
        response = self.client.get(reverse("accounts:me"))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"id": self.user.pk, "username": self.user.username})

    def test_anonymous_current_user_returns_documented_403(self):
        self.assert_auth_required(self.client.get(reverse("accounts:me")))

    def test_expired_session_is_rejected(self):
        self.login()
        Session.objects.filter(session_key=self.client.session.session_key).update(expire_date=timezone.now() - timedelta(seconds=1))
        self.assert_auth_required(self.client.get(reverse("accounts:me")))

    def test_invalid_session_is_rejected(self):
        self.client.cookies[settings.SESSION_COOKIE_NAME] = "unrecognized-session"
        self.assert_auth_required(self.client.get(reverse("accounts:me")))

    def test_deactivated_authenticated_user_loses_access(self):
        self.login()
        self.user.is_active = False
        self.user.save(update_fields=["is_active"])
        self.assert_auth_required(self.client.get(reverse("accounts:me")))

    def test_logout_without_csrf_rejected_and_session_kept(self):
        self.login()
        response = self.client.post(reverse("accounts:logout"))
        self.assertEqual(response.status_code, 403)
        self.assertEqual(response.json()["code"], "csrf_failed")
        self.assertEqual(self.client.get(reverse("accounts:me")).status_code, 200)

    def test_logout_invalidates_server_session_and_clears_cookie(self):
        self.login()
        old_key = self.client.session.session_key
        response = self.client.post(reverse("accounts:logout"), HTTP_X_CSRFTOKEN=self.csrf())
        self.assertEqual(response.json(), {"message": "Logout successful."})
        self.assertEqual(response.cookies[settings.SESSION_COOKIE_NAME].value, "")
        self.assertFalse(Session.objects.filter(session_key=old_key).exists())
        self.client.cookies[settings.SESSION_COOKIE_NAME] = old_key
        self.assert_auth_required(self.client.get(reverse("accounts:me")))

    def test_repeated_anonymous_logout_is_safe_but_still_requires_csrf(self):
        for _ in range(2):
            response = self.client.post(reverse("accounts:logout"), HTTP_X_CSRFTOKEN=self.csrf())
            self.assertEqual(response.status_code, 200)
        self.assertEqual(self.client.post(reverse("accounts:logout")).status_code, 403)

    def test_get_cannot_log_out(self):
        self.login()
        self.assertEqual(self.client.get(reverse("accounts:logout")).status_code, 405)
        self.assertEqual(self.client.get(reverse("accounts:me")).status_code, 200)

    def test_nonstaff_user_has_app_access_but_not_admin(self):
        self.login()
        self.assertEqual(self.client.get(reverse("accounts:me")).status_code, 200)
        self.assertEqual(self.client.get(reverse("admin:index")).status_code, 302)

    def test_health_remains_public(self):
        response = self.client.get(reverse("health"))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"status": "ok", "service": "Central Medi Clinic API"})

    def test_auth_responses_cannot_be_cached(self):
        responses = [self.client.get(reverse("accounts:csrf")), self.client.get(reverse("accounts:me")), self.login(password="invalid"), self.login(), self.client.post(reverse("accounts:logout"), HTTP_X_CSRFTOKEN=self.csrf())]
        for response in responses:
            with self.subTest(status=response.status_code):
                self.assertIn("no-store", response["Cache-Control"])
                self.assertIn("private", response["Cache-Control"])

    def test_five_failures_allowed_then_sixth_attempt_limited(self):
        for _ in range(5):
            self.assertEqual(self.login(password="invalid").status_code, 400)
        response = self.login()
        self.assertEqual(response.status_code, 429)
        self.assertEqual(response.json()["code"], "rate_limited")
        self.assertEqual(response["Retry-After"], "900")

    @override_settings(LOGIN_CLIENT_FAILURE_LIMIT=3)
    def test_client_safeguard_blocks_username_rotation(self):
        for index in range(3):
            self.assertEqual(self.login(username=f"unknown-{index}").status_code, 400)
        self.assertEqual(self.login(username="another-user").status_code, 429)

    def test_other_clients_have_independent_counters(self):
        for _ in range(5):
            self.login(password="invalid", REMOTE_ADDR="192.0.2.1")
        self.assertEqual(self.login(REMOTE_ADDR="192.0.2.2").status_code, 200)

    def test_success_resets_pair_failures_but_retains_client_safeguard(self):
        for _ in range(4):
            self.login(password="invalid")
        self.assertEqual(self.login().status_code, 200)
        for _ in range(5):
            self.assertEqual(self.login(password="invalid").status_code, 400)
        self.assertEqual(self.login().status_code, 429)

    def test_rate_window_expires_without_real_waiting(self):
        with patch("django.core.cache.backends.locmem.time.time", return_value=1000):
            for _ in range(5):
                self.login(password="invalid")
        with patch("django.core.cache.backends.locmem.time.time", return_value=1899):
            self.assertEqual(self.login().status_code, 429)
        with patch("django.core.cache.backends.locmem.time.time", return_value=1901):
            self.assertEqual(self.login().status_code, 200)

    def test_forwarded_headers_cannot_evade_default_client_identification(self):
        for index in range(5):
            self.login(password="invalid", HTTP_X_FORWARDED_FOR=f"192.0.2.{index}", HTTP_X_REAL_IP=f"192.0.2.{index}")
        self.assertEqual(self.login(HTTP_X_REAL_IP="192.0.2.200").status_code, 429)

    @override_settings(TRUSTED_PROXY_IPS=["127.0.0.1"])
    def test_only_explicit_proxy_can_supply_single_valid_real_ip(self):
        factory = RequestFactory()
        self.assertEqual(client_address(factory.get("/", REMOTE_ADDR="127.0.0.1", HTTP_X_REAL_IP="192.0.2.10")), "192.0.2.10")
        self.assertEqual(client_address(factory.get("/", REMOTE_ADDR="127.0.0.1", HTTP_X_REAL_IP="invalid, 192.0.2.10")), "127.0.0.1")
        self.assertEqual(client_address(factory.get("/", REMOTE_ADDR="192.0.2.20", HTTP_X_REAL_IP="192.0.2.10")), "192.0.2.20")

    def test_password_and_session_identifiers_absent_from_response(self):
        response = self.login()
        body = json.dumps(response.json())
        self.assertNotIn(self.password, body)
        self.assertNotIn(self.user.password, body)
        self.assertNotIn(self.client.session.session_key, body)
