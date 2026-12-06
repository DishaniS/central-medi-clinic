"""Fail closed on missing production inputs; no provider/host is assumed."""
from urllib.parse import urlsplit
from django.core.exceptions import ImproperlyConfigured

def validate_production(secret, hosts, csrf, cors, engine, rate_mode):
    if len(secret) < 50 or len(set(secret)) < 5 or any(value in secret.lower() for value in ('replace-with', 'django-insecure', 'change-me')):
        raise ImproperlyConfigured('Production requires a strong generated SECRET_KEY.')
    if not hosts or any(not host or '*' in host or '/' in host or ':' in host for host in hosts):
        raise ImproperlyConfigured('Production requires explicit ALLOWED_HOSTS without wildcards or URLs.')
    for name, origins in [('CSRF_TRUSTED_ORIGINS', csrf), ('CORS_ALLOWED_ORIGINS', cors)]:
        if name.startswith('CSRF') and not origins:
            raise ImproperlyConfigured('Production requires exact HTTPS CSRF_TRUSTED_ORIGINS.')
        for origin in origins:
            parsed = urlsplit(origin)
            if parsed.scheme != 'https' or not parsed.hostname or '*' in origin or parsed.username or parsed.password or parsed.path or parsed.query or parsed.fragment:
                raise ImproperlyConfigured('Production origins must be exact HTTPS origins without paths or wildcards.')
    if engine != 'django.db.backends.postgresql':
        raise ImproperlyConfigured('Production requires an explicitly configured PostgreSQL DATABASE_URL.')
    if rate_mode not in ('single-process', 'trusted-ingress', 'postgres'):
        raise ImproperlyConfigured('Select AUTH_RATE_LIMIT_MODE and satisfy its documented deployment gate.')
