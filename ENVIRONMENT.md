# Environment inventory

Process variables override ignored local .env files. All examples are placeholders. Secrets belong exclusively in the backend secret manager, never VITE_ variables. See backend/production.env.example for Vercel and backend/container.env.example for the alternative.

## Vercel backend

| Exact name | Required value / purpose |
| --- | --- |
| DJANGO_SETTINGS_MODULE | config.vercel, including native build discovery |
| SECRET_KEY | Privately generated cryptographic randomness, at least 50 characters; stable across deployments |
| DATABASE_URL | Neon pooled runtime URL, percent-encoded credentials, sslmode=verify-full&sslrootcert=system |
| DEBUG | False |
| ALLOWED_HOSTS | Exact actual backend hostname(s), comma-separated, no scheme/wildcard; add an observed frontend Host only after verifying the rewrite behavior |
| CSRF_TRUSTED_ORIGINS | Exact https://FRONTEND_HOST,https://BACKEND_HOST; backend origin supports admin |
| CORS_ALLOWED_ORIGINS | Empty for same-origin browser API rewrite |
| SESSION_DURATION_SECONDS | 43200, absolute 12h |
| AUTH_RATE_LIMIT_MODE | postgres, mandatory shared enforcement |
| AUTH_CLIENT_IP_SOURCE | vercel, validated single x-vercel-forwarded-for only with native VERCEL=1 |
| AUTH_RATE_LIMIT_MAX_ROWS | 10000 counters plus one reserved capacity row; allowed 2–100000 |
| LOGIN_FAILURE_LIMIT | 5 per case-folded account/client pair |
| LOGIN_CLIENT_FAILURE_LIMIT | 20 across accounts per client |
| LOGIN_FAILURE_WINDOW_SECONDS | 900 fixed from first failure |
| TRUST_PROXY_HTTPS | True only on verified native Vercel ingress; x-forwarded-proto=https |
| TRUSTED_PROXY_IPS | Empty, no alternate X-Real-IP proxy trust |
| SECURE_HSTS_SECONDS | 0 pending HTTPS/domain validation |
| SECURE_HSTS_INCLUDE_SUBDOMAINS | False initially |
| SECURE_HSTS_PRELOAD | False initially |

VERCEL=1 is a provider system variable, not a client proof by itself. Enable system environment variables; never imitate native ingress on an arbitrary public host. Official [headers](https://vercel.com/docs/headers/request-headers) describe overwritten IP and forwarded scheme. Cross-project original-client identity and spoof resistance require hosted checks. Secure/HttpOnly cookies, SameSite=Lax and SSL redirect are derived settings, not extra environment inputs.

config.vercel requires PostgreSQL, TLS verify-full and system roots, CONN_MAX_AGE=0, CONN_HEALTH_CHECKS=True, DISABLE_SERVER_SIDE_CURSORS=True and prepare_threshold=None. Login lock/statement timeouts use transaction-local SET LOCAL, avoiding pooled session state. There is no application DIRECT_URL variable: temporarily use DATABASE_URL with the Neon direct hostname for maintenance. Never migrate during build/startup/invocation.

sslrootcert=system uses the driver's OpenSSL CA store. On Windows maintenance, standard driver variable SSL_CERT_FILE may point to a verified PEM CA bundle. Alternatively use config.settings and a direct URL containing sslrootcert=C:/actual/verified/ca-bundle.pem. Keep verify-full; actual hosted CA availability remains a gate. Do not commit CA/private files or connection strings.

## Frontend and normal local development

| Exact name | Scope/value |
| --- | --- |
| VITE_API_BASE_URL | Public build/dev input: /api/ |
| LOCAL_API_PROXY_TARGET | Local Vite dev/preview only: http://127.0.0.1:19001 |

Actual hosted browser origin: https://central-medi-clinic.vercel.app. Actual backend origin: https://backend-eight-lac-nm6zfham0n.vercel.app. For this same-origin API proxy, keep VITE_API_BASE_URL=/api/ and CORS_ALLOWED_ORIGINS empty. Manually verify the production backend CSRF_TRUSTED_ORIGINS includes the frontend HTTPS origin and preserves the backend origin for admin; for just these two origins the comma-separated value is https://central-medi-clinic.vercel.app,https://backend-eight-lac-nm6zfham0n.vercel.app. Append only if missing; preserve any other explicitly reviewed origins. Current dashboard values were not inspected or changed automatically.

Phase11.3 fixes strict slash matching in frontend rewrites and API header matchers, not an environment variable. No extra ALLOWED_HOSTS value is recommended from public health/404 responses: actual forwarded Host is not exposed there and must be observed privately before changing its allowlist. Do not change DATABASE_URL, SECRET_KEY, SSL_CERT_FILE, runtime role, trusted client-IP settings, cookies or local ports to address this routing failure. Backend redeployment is needed only if a separately verified environment change is made.

Normal backend/.env and frontend/.env remain unchanged. Local DEBUG=True defaults to SQLite when DATABASE_URL is absent, localhost/127 hosts and HTTP5173 origins. AUTH_CLIENT_IP_SOURCE defaults peer; AUTH_RATE_LIMIT_MODE defaults unconfigured and retains the existing development cache. Normal local mode does not query the new table. Do not migrate the normal database for this phase.

Start npm run dev in frontend, and .\.venv\Scripts\python.exe manage.py runserver 127.0.0.1:19001 in backend; check listeners and reuse healthy servers first. LOCAL_API_PROXY_TARGET is not a hosted API rewrite or PORT.

## Build, container and CI

backend/.python-version selects supported Python3.13; inspect actual patch logs. Native detection resolves manage.py / WSGI_APPLICATION. No Gunicorn command, PORT or Docker on Vercel. Automatic collection uses STATIC_ROOT and manifest storage. Explicit collectstatic through config.vercel selects secretless build settings with a dummy database; normal WSGI never selects that branch. The standalone config.build_static probe also requires no secrets/database. Native discovery imports runtime settings and needs backend environment configured; do not use dummy runtime secrets to pass deployment.

Container-only: DJANGO_SETTINGS_MODULE=config.container, AUTH_RATE_LIMIT_MODE=single-process, WEB_CONCURRENCY=1, PORT=8000 fallback, AUTH_CACHE_BACKEND=django.core.cache.backends.locmem.LocMemCache, AUTH_CACHE_LOCATION=central-medi-clinic-auth. Single-process forces one worker/thread; trusted-ingress mode requires proved distributed ingress limits. Trust headers only after verifying that alternative boundary.

CI=true unlocks config.ci and forces isolated in-memory SQLite. The manual workflow's validate_container defaults false. No hosted CI was triggered.
