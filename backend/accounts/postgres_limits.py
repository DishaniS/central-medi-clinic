"""Fixed-window login counters serialized by PostgreSQL row locks.

No session-level locks, process-local concurrency assumptions or raw identities.
All transactions finish before a pooled connection is returned.
"""
from contextlib import contextmanager
from datetime import timedelta

from django.conf import settings
from django.db import DatabaseError, connection, transaction
from django.utils import timezone

from .models import LoginFailureBucket
from .throttles import LoginFailureLimit, RateLimitUnavailable

CAPACITY_KEY = "!capacity"


def require_postgres():
    if connection.vendor != "postgresql":
        raise RateLimitUnavailable()


def transaction_timeouts():
    # Transaction-local settings work with PgBouncer transaction pooling; no
    # unsupported startup options or session state leak to the next borrower.
    with connection.cursor() as cursor:
        cursor.execute("SET LOCAL lock_timeout = '10s'")
        cursor.execute("SET LOCAL statement_timeout = '20s'")


def cleanup_expired(limit=100):
    """Bounded work; skip in-flight attempts and allow a full-window grace."""
    require_postgres()
    cutoff = timezone.now() - timedelta(seconds=settings.LOGIN_FAILURE_WINDOW_SECONDS)
    with transaction.atomic():
        transaction_timeouts()
        keys = list(LoginFailureBucket.objects.select_for_update(skip_locked=True)
                    .filter(expires_at__lte=cutoff).order_by("key")
                    .values_list("key", flat=True)[:limit])
        return LoginFailureBucket.objects.filter(key__in=keys).delete()[0]


class PostgresLoginFailureLimit(LoginFailureLimit):
    def __init__(self, request, username):
        super().__init__(request, username)
        self.lock = self.locked()

    def admit(self):
        keys = (self.client_key, self.pair_key)
        if LoginFailureBucket.objects.filter(key__in=keys).count() == 2:
            return
        # A short admission transaction enforces a hard global row cap. The
        # guard is released before password hashing or client locks are taken.
        with transaction.atomic():
            transaction_timeouts()
            LoginFailureBucket.objects.get_or_create(key=CAPACITY_KEY)
            LoginFailureBucket.objects.select_for_update().get(key=CAPACITY_KEY)
            missing = set(keys) - set(LoginFailureBucket.objects.filter(key__in=keys)
                                      .values_list("key", flat=True))
            count = LoginFailureBucket.objects.exclude(key=CAPACITY_KEY).count()
            if count + len(missing) > settings.AUTH_RATE_LIMIT_MAX_ROWS:
                raise RateLimitUnavailable()
            for key in sorted(missing):
                LoginFailureBucket.objects.create(key=key, expires_at=timezone.now())

    @contextmanager
    def locked(self):
        try:
            require_postgres()
            cleanup_expired()
            self.admit()
            with transaction.atomic():
                transaction_timeouts()
                # Consistent order, client first: username rotation shares lock.
                self.client = LoginFailureBucket.objects.select_for_update().get(key=self.client_key)
                self.pair = LoginFailureBucket.objects.select_for_update().get(key=self.pair_key)
                if self.client.expires_at is None or self.pair.expires_at is None:
                    raise RateLimitUnavailable()
                yield
        except (DatabaseError, LoginFailureBucket.DoesNotExist):
            raise RateLimitUnavailable() from None

    def blocked(self):
        now = timezone.now()
        return any(bucket.expires_at > now and bucket.failures >= threshold
                   for bucket, threshold in ((self.client, settings.LOGIN_CLIENT_FAILURE_LIMIT),
                                             (self.pair, settings.LOGIN_FAILURE_LIMIT)))

    def record_failure(self):
        now = timezone.now()
        for bucket in (self.client, self.pair):
            if bucket.expires_at <= now or bucket.failures == 0:
                bucket.failures = 1
                bucket.expires_at = now + timedelta(seconds=settings.LOGIN_FAILURE_WINDOW_SECONDS)
            else:
                bucket.failures += 1
            bucket.save(update_fields=["failures", "expires_at"])

    def reset_pair(self):
        self.pair.failures = 0
        self.pair.expires_at = timezone.now()
        self.pair.save(update_fields=["failures", "expires_at"])
