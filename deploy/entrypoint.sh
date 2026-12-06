#!/bin/sh
set -eu

# No migrations, account creation or real secrets at build/start time.
test -f /app/frontend-dist/index.html
exec gunicorn config.wsgi:application -c gunicorn.conf.py "$@"
