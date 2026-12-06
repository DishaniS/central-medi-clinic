"""Linux startup: gunicorn config.wsgi:application -c gunicorn.conf.py"""
import os
mode = os.environ.get('AUTH_RATE_LIMIT_MODE', 'unconfigured')
if mode not in ('single-process', 'trusted-ingress'):
    raise RuntimeError('Choose and verify AUTH_RATE_LIMIT_MODE before launch.')
workers = 1 if mode == 'single-process' else int(os.environ.get('WEB_CONCURRENCY', '1'))
threads = 1
if not 1 <= workers <= 8:
    raise RuntimeError('WEB_CONCURRENCY must be between 1 and 8.')
bind = '0.0.0.0:' + str(int(os.environ.get('PORT', '8000')))
timeout = 30
accesslog = '-'
errorlog = '-'
# Do not include query strings, credentials, cookies or request bodies.
access_log_format = '%(m)s %(U)s %(s)s %(L)s'
# Proxy scheme recognition belongs to the explicitly configured Django boundary.
forwarded_allow_ips = ''
