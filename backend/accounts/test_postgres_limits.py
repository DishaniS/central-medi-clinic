from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Barrier, Event
from unittest import skipUnless
from unittest.mock import patch
from contextlib import contextmanager

from django.contrib.auth import get_user_model
from django.db import connection, connections, close_old_connections, DatabaseError, transaction
from django.test import SimpleTestCase, TransactionTestCase, override_settings, RequestFactory, TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from .models import LoginFailureBucket
from .postgres_limits import PostgresLoginFailureLimit, cleanup_expired, CAPACITY_KEY
from .throttles import RateLimitUnavailable, client_address


@override_settings(AUTH_CLIENT_IP_SOURCE="vercel")
class VercelIdentityTests(SimpleTestCase):
    def test_requires_native_environment_and_one_valid_platform_address(self):
        factory = RequestFactory()
        with patch.dict("os.environ", {"VERCEL": "1"}):
            request = factory.get("/", HTTP_X_VERCEL_FORWARDED_FOR="2001:db8::1", HTTP_X_REAL_IP="203.0.113.99")
            self.assertEqual(client_address(request), "2001:db8::1")
            for value in ("", "unknown", "203.0.113.1, 203.0.113.2", "203.0.113.1:123"):
                with self.subTest(value=value), self.assertRaises(RateLimitUnavailable):
                    client_address(factory.get("/", HTTP_X_VERCEL_FORWARDED_FOR=value))
        with patch.dict("os.environ", {"VERCEL": "0"}), self.assertRaises(RateLimitUnavailable):
            client_address(request)


@override_settings(AUTH_RATE_LIMIT_MODE="postgres", AUTH_CLIENT_IP_SOURCE="peer")
class LoginStoreFailureTests(TestCase):
    def test_store_failure_does_not_authenticate_or_expose_details(self):
        with patch("accounts.postgres_limits.require_postgres", side_effect=DatabaseError("private connection string")):
            response = APIClient().post("/api/auth/login/", {"username": "x", "password": "x"}, format="json")
        self.assertEqual(response.status_code, 503)
        self.assertNotIn(b"private connection", response.content)

    @override_settings(PASSWORD_HASHERS=["django.contrib.auth.hashers.MD5PasswordHasher"])
    def test_commit_failure_cannot_leave_authenticated_session(self):
        get_user_model().objects.create_user("commit-user", password="test-only")

        @contextmanager
        def failed_commit(limiter):
            yield
            raise RateLimitUnavailable()

        client = APIClient()
        with patch.object(PostgresLoginFailureLimit, "locked", failed_commit), \
             patch.object(PostgresLoginFailureLimit, "blocked", return_value=False), \
             patch.object(PostgresLoginFailureLimit, "reset_pair"):
            response = client.post("/api/auth/login/", {"username": "commit-user", "password": "test-only"}, format="json")
        self.assertEqual(response.status_code, 503)
        self.assertEqual(client.get("/api/auth/me/").status_code, 403)


@skipUnless(connection.vendor == "postgresql", "Real PostgreSQL row locks required")
@override_settings(AUTH_RATE_LIMIT_MODE="postgres", AUTH_CLIENT_IP_SOURCE="peer",
                   AUTH_RATE_LIMIT_MAX_ROWS=10000,
                   PASSWORD_HASHERS=["django.contrib.auth.hashers.MD5PasswordHasher"])
class SharedLoginLimitTests(TransactionTestCase):
    def limiter(self, username="unknown", address="203.0.113.1"):
        return PostgresLoginFailureLimit(RequestFactory().get("/", REMOTE_ADDR=address), username)

    def failure(self, username="unknown", address="203.0.113.1"):
        limiter = self.limiter(username, address)
        with limiter.lock:
            if limiter.blocked():
                return "blocked"
            limiter.record_failure()
        return "failed"

    def race(self, entries):
        barrier = Barrier(len(entries))
        def worker(entry):
            close_old_connections()
            try:
                barrier.wait(timeout=10)
                try:
                    return self.failure(*entry)
                except RateLimitUnavailable:
                    return "unavailable"
            finally:
                connections["default"].close()
        with ThreadPoolExecutor(max_workers=len(entries)) as pool:
            return list(pool.map(worker, entries, timeout=45))

    @override_settings(LOGIN_FAILURE_LIMIT=5)
    def test_overlapping_pair_attempts_only_five_failures_are_admitted(self):
        results = self.race([("unknown", "203.0.113.1")] * 8)
        self.assertEqual(results.count("failed"), 5, results)
        self.assertEqual(results.count("blocked"), 3, results)
        self.assertEqual(LoginFailureBucket.objects.get(key=self.limiter().pair_key).failures, 5)

    @override_settings(LOGIN_CLIENT_FAILURE_LIMIT=4)
    def test_overlapping_username_rotation_shares_client_threshold(self):
        results = self.race([(f"unknown-{i}", "203.0.113.1") for i in range(8)])
        self.assertEqual(results.count("failed"), 4, results)
        self.assertEqual(results.count("blocked"), 4, results)

    def test_window_is_fixed_and_expired_counts_restart(self):
        self.failure()
        key = self.limiter().pair_key
        expiry = LoginFailureBucket.objects.get(key=key).expires_at
        self.failure()
        self.assertEqual(LoginFailureBucket.objects.get(key=key).expires_at, expiry)
        LoginFailureBucket.objects.exclude(key=CAPACITY_KEY).update(expires_at=timezone.now()-timedelta(seconds=1))
        self.failure()
        self.assertEqual(LoginFailureBucket.objects.get(key=key).failures, 1)

    def test_success_resets_pair_but_preserves_client_count_and_session_contract(self):
        get_user_model().objects.create_user("valid", password="test-only")
        self.failure("valid", "127.0.0.1")
        client = APIClient(enforce_csrf_checks=True)
        token = client.get("/api/auth/csrf/").json()["csrfToken"]
        response = client.post("/api/auth/login/", {"username": "valid", "password": "test-only"},
                               format="json", HTTP_X_CSRFTOKEN=token)
        self.assertEqual(response.status_code, 200)
        limiter = self.limiter("valid", "127.0.0.1")
        self.assertEqual(LoginFailureBucket.objects.get(key=limiter.pair_key).failures, 0)
        self.assertEqual(LoginFailureBucket.objects.get(key=limiter.client_key).failures, 1)
        self.assertEqual(client.get("/api/auth/me/").status_code, 200)
        self.assertLessEqual(client.session.get_expiry_age(), 43200)
        self.assertGreater(client.session.get_expiry_age(), 43190)

    @override_settings(AUTH_RATE_LIMIT_MAX_ROWS=4)
    def test_concurrent_admission_never_exceeds_hard_capacity(self):
        results = self.race([("u", f"203.0.113.{i}") for i in range(1, 5)])
        self.assertEqual(results.count("failed"), 2, results)
        self.assertEqual(results.count("unavailable"), 2, results)
        self.assertEqual(LoginFailureBucket.objects.exclude(key=CAPACITY_KEY).count(), 4)

    def test_cleanup_is_bounded_keeps_guard_active_and_recent_rows(self):
        self.failure()
        old = timezone.now() - timedelta(seconds=1801)
        for i in range(3):
            LoginFailureBucket.objects.create(key=f"expired-{i}", expires_at=old)
        self.assertEqual(cleanup_expired(limit=2), 2)
        self.assertEqual(LoginFailureBucket.objects.count(), 4)
        self.assertTrue(LoginFailureBucket.objects.filter(key=CAPACITY_KEY).exists())

    def test_cleanup_skips_rows_locked_by_an_independent_connection(self):
        LoginFailureBucket.objects.create(key="old", expires_at=timezone.now()-timedelta(seconds=1801))
        locked, release = Event(), Event()
        def hold():
            close_old_connections()
            try:
                with transaction.atomic():
                    LoginFailureBucket.objects.select_for_update().get(key="old")
                    locked.set()
                    release.wait(timeout=10)
            finally:
                connections["default"].close()
        with ThreadPoolExecutor(max_workers=1) as pool:
            future = pool.submit(hold)
            try:
                self.assertTrue(locked.wait(timeout=10))
                self.assertEqual(cleanup_expired(), 0)
            finally:
                release.set()
            future.result(timeout=10)
        self.assertEqual(cleanup_expired(), 1)

    def test_database_contains_only_hmac_identifiers_and_counts(self):
        self.failure("raw-username", "203.0.113.123")
        for key in LoginFailureBucket.objects.exclude(key=CAPACITY_KEY).values_list("key", flat=True):
            self.assertNotIn("raw-username", key)
            self.assertNotIn("203.0.113", key)
