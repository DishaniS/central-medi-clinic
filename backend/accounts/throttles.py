"""Failed-login limits. Cache must support atomic add/incr for shared workers."""

from hashlib import sha256
from ipaddress import ip_address
from threading import RLock

from django.conf import settings
from django.core.cache import cache
from django.utils.crypto import salted_hmac


# Bounded, per-client striped locks close check/authenticate/update races locally.
# A shared production cache shares counts; strict distributed concurrency limits
# must also be enforced at the trusted ingress (see deployment documentation).
_locks = [RLock() for _ in range(64)]


def client_address(request):
    if settings.AUTH_CLIENT_IP_SOURCE == "vercel":
        # Only enabled on the native Vercel ingress. Never accept a user X-Real-IP.
        import os
        if os.environ.get("VERCEL") != "1":
            raise RateLimitUnavailable()
        try:
            return str(ip_address(request.META.get("HTTP_X_VERCEL_FORWARDED_FOR", "")))
        except ValueError:
            raise RateLimitUnavailable() from None
    peer = request.META.get("REMOTE_ADDR", "unknown")
    if peer in settings.TRUSTED_PROXY_IPS:
        # Only use a single validated address from a proxy that overwrites it.
        try:
            return str(ip_address(request.META.get("HTTP_X_REAL_IP", "")))
        except ValueError:
            pass
    return peer


class RateLimitUnavailable(Exception):
    pass


def cache_call(method, *args, **kwargs):
    try:
        return getattr(cache, method)(*args, **kwargs)
    except ValueError:
        if method == 'incr':
            raise
        raise RateLimitUnavailable() from None
    except Exception:
        # Cache failures must never turn off the login safeguard.
        raise RateLimitUnavailable() from None


class LoginFailureLimit:
    def __init__(self, request, username):
        client = client_address(request)
        digest = lambda value: salted_hmac("login-failures", value, algorithm="sha256").hexdigest()
        self.client_key = "login:client:" + digest(client)
        self.pair_key = "login:pair:" + digest(client + "\0" + username.casefold())
        self.lock = _locks[int(sha256(client.encode()).hexdigest(), 16) % len(_locks)]

    def blocked(self):
        return (
            cache_call("get", self.pair_key, 0) >= settings.LOGIN_FAILURE_LIMIT
            or cache_call("get", self.client_key, 0) >= settings.LOGIN_CLIENT_FAILURE_LIMIT
        )

    def record_failure(self):
        for key in (self.pair_key, self.client_key):
            # First failure starts a fixed window; incr does not extend its TTL.
            if not cache_call("add", key, 1, timeout=settings.LOGIN_FAILURE_WINDOW_SECONDS):
                try:
                    cache_call("incr", key)
                except ValueError:  # Counter expired between add and increment.
                    cache_call("add", key, 1, timeout=settings.LOGIN_FAILURE_WINDOW_SECONDS)

    def reset_pair(self):
        # Keep the client-wide safeguard against username rotation.
        cache_call("delete", self.pair_key)


def login_limiter(request, username):
    if settings.AUTH_RATE_LIMIT_MODE == "postgres":
        from .postgres_limits import PostgresLoginFailureLimit
        return PostgresLoginFailureLimit(request, username)
    return LoginFailureLimit(request, username)
