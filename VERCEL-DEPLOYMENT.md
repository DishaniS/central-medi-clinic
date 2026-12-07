# Manual Vercel frontend / Django backend / Neon deployment

Prepared 2026-12-06 for a personal non-commercial portfolio, target monthly cost $0. These are subsequent owner actions; none were executed against cloud accounts in this phase. Use synthetic hosted records. Do not transfer backend/db.sqlite3, local accounts, password hashes or the owner's item. Stop if signup/configuration requests a paid resource, unresolved security workaround or unapproved source publication.

Frontend configuration finalized 2026-12-07 against the actual backend production origin **https://backend-eight-lac-nm6zfham0n.vercel.app**. The owner reports backend health, hosted administrator login and Neon connectivity passed. The generated frontend/vercel.json is now included in the 198-path source manifest; it remains local pending reviewed publication. No frontend deployment, backend configuration change or database operation was performed in this frontend-finalization task. The earlier backend/database steps below are reference instructions; do not repeat them to deploy this frontend.

## 1. Review and publish source separately

Review SOURCE-MANIFEST.txt and Git status; repeat secret and staged-source checks before separately authorizing publication. The deployment preparation has been merged into main in the private [repository](https://github.com/DishaniS/central-medi-clinic); the finalized frontend routing and this documentation still need reviewed publication. Choose the reviewed branch/commit explicitly in each Vercel import. Do not merge main automatically. Keep both projects on compatible reviewed backend/frontend revisions.

Confirm [Hobby/fair use](https://vercel.com/docs/limits/fair-use-guidelines), personal private-repository eligibility, build/function/transfer quotas and [Neon Free](https://neon.com/pricing) in actual dashboards. No paid upgrades, hosting purchases or additional paid services. Use provider-generated domains.

## 2. Create Neon Free and obtain two connections

Create one Free PostgreSQL project in a mutually available nearby region. Record database name, actual supported patched PostgreSQL version and project/region privately. Use new credentials. In Connect, select database/role and copy the pooled URL (hostname includes -pooler) and the direct URL (pooling off). Percent-encode credentials. Store both privately, never in source, shell history, screenshots, build arguments or frontend variables.

Use `sslmode=verify-full&sslrootcert=system` with the runtime pooled URL. Inspect the runtime CA store before release. For Windows maintenance, configure OpenSSL `SSL_CERT_FILE` to an independently verified CA bundle; Windows native certificate storage is not automatically a libpq PEM store. Keep optional supported provider connection parameters. If a CA path is needed for maintenance, use config.settings with an actual verified PEM path in sslrootcert, still verify-full. Never use require/disable as a hosted fallback.

Neon uses [transaction pooling](https://neon.com/docs/connect/connection-pooling). Runtime disables persistent connections, server-side cursors and automatic prepared statements. Login uses row locks/SET LOCAL only inside transactions. Existing conditional writes remain atomic SQL compare-and-swap. Direct connections are required for migration/backup operations and session-dependent tools. [Neon TLS guidance](https://neon.com/docs/connect/connect-securely).

## 3. Migrate and bootstrap through a separate maintenance shell

Use a separate Python3.13 environment with backend/requirements.txt, not the running local venv. From backend, install requirements there. Privately configure process environment using a secure prompt or secret manager, with values from production.env.example. Never overwrite normal backend/.env. Set DATABASE_URL to the **direct new Neon database**, DJANGO_SETTINGS_MODULE=config.vercel, DEBUG=False and a new stable generated SECRET_KEY. Configure explicit intended hostnames/origins before check; if actual domains are not yet assigned, defer these commands until backend project creation assigns them. Maintenance commands need no fake VERCEL marker; they do not accept login requests.

For an already installed isolated environment, replace `C:\PRIVATE\venv\Scripts\python.exe` below with its actual interpreter:

In a fresh PowerShell maintenance shell, set the private inputs without putting their values into command history. Obtain the strong SECRET_KEY from a password manager and reuse that same value in the backend Vercel secret manager; do not regenerate it on every deploy. Replace the host/origin prompts with the actual assigned domains, not example hosts:

```powershell
$env:DJANGO_SETTINGS_MODULE = 'config.vercel'
$env:DEBUG = 'False'
$env:ALLOWED_HOSTS = Read-Host 'Actual backend hostname (no scheme)'
$env:CSRF_TRUSTED_ORIGINS = Read-Host 'Exact frontend and backend HTTPS origins, comma-separated'
$env:CORS_ALLOWED_ORIGINS = ''
$env:AUTH_RATE_LIMIT_MODE = 'postgres'
$env:AUTH_CLIENT_IP_SOURCE = 'vercel'
$env:AUTH_RATE_LIMIT_MAX_ROWS = '10000'
$env:LOGIN_FAILURE_LIMIT = '5'
$env:LOGIN_CLIENT_FAILURE_LIMIT = '20'
$env:LOGIN_FAILURE_WINDOW_SECONDS = '900'
$env:SESSION_DURATION_SECONDS = '43200'
$env:TRUST_PROXY_HTTPS = 'True'
$env:TRUSTED_PROXY_IPS = ''
$privateInput = Read-Host 'Stable generated SECRET_KEY' -AsSecureString
$env:SECRET_KEY = [System.Net.NetworkCredential]::new('', $privateInput).Password
$privateInput = Read-Host 'New Neon DIRECT URL with verify-full and system roots' -AsSecureString
$env:DATABASE_URL = [System.Net.NetworkCredential]::new('', $privateInput).Password
Remove-Variable privateInput
```

If the Windows OpenSSL store needs it, set SSL_CERT_FILE to the actual verified CA bundle path before connecting. Do not use the normal frontend/backend terminal for maintenance.

```powershell
& 'C:\PRIVATE\venv\Scripts\python.exe' -m pip check
& 'C:\PRIVATE\venv\Scripts\python.exe' manage.py check --deploy
& 'C:\PRIVATE\venv\Scripts\python.exe' manage.py migrate --plan
& 'C:\PRIVATE\venv\Scripts\python.exe' manage.py migrate --noinput
& 'C:\PRIVATE\venv\Scripts\python.exe' manage.py showmigrations
& 'C:\PRIVATE\venv\Scripts\python.exe' manage.py createsuperuser
```

Inspect the direct database identity before migrate. This applies the existing schema/category seed migrations and new accounts0001_loginfailurebucket only to Neon. Do not run against normal SQLite. HSTS warnings remain expected until actual HTTPS scope review; resolve any other unexpected warning. Never put passwords on the command line.

For a separate non-staff demonstration user, run `manage.py shell` using the same interpreter and enter:

```python
from getpass import getpass
from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
User = get_user_model()
name = input('New demonstration username: ').strip()
password = getpass('New demonstration password: ')
validate_password(password)
user = User.objects.create_user(username=name, password=password)
del password
```

Do not hardcode or commit these credentials. Do not reuse the normal local account. Verify staff separation and eight seeded categories. Use a separate migration role with DDL access; grant the runtime role only required schema usage, table DML and sequence access (including sessions, auth and accounts counters). Never run the application as a PostgreSQL superuser. Check actual Neon role capabilities rather than assuming role names confer least privilege.

## 4. Create/import the native Django Vercel project

Import the existing private GitHub repository into a new **backend** Vercel Hobby project, selecting the reviewed branch. Root directory **backend**, framework **Django** (native detection), Python **3.13** via .python-version. Retain requirements.txt installation and native framework defaults; no Gunicorn, runserver, Docker command, old @vercel/python builds/routes wrapper or fabricated API entry point. Leave build/output overrides unset unless actual current Vercel guidance requires them.

Enable provider system environment variables. Configure every backend input in [ENVIRONMENT.md](ENVIRONMENT.md) / production.env.example: strong stable SECRET_KEY, pooled runtime DATABASE_URL, DEBUG=False, config.vercel, exact hosts/HTTPS origins, AUTH_RATE_LIMIT_MODE=postgres, AUTH_CLIENT_IP_SOURCE=vercel, thresholds5/20/900, cap10000, TRUST_PROXY_HTTPS=True, empty TRUSTED_PROXY_IPS and CORS, absolute43200 session. No backend secret in frontend. Set values for intended production scope; do not connect arbitrary preview deployments to the production database. Use separate disposable Neon branches/environments for previews or disable unneeded previews.

The project setup/domain assignment and database bootstrap may need to be completed before its first successful deployment. Never weaken host/origin/secret validation to force the initial build. If an initial automatic deployment starts before environment setup, do not treat its failure as release validation; configure then redeploy deliberately.

Native detection discovers manage.py and config.wsgi.application. config.vercel loads the security/runtime policy for WSGI. Explicit collectstatic uses secretless config.build_static settings with manifest storage; native collection redirects STATIC_ROOT into the CDN and retains the manifest. Runtime discovery still requires the configured backend environment but makes no database query. No migration/account creation is part of build/startup. [Django framework documentation](https://vercel.com/docs/frameworks/full-stack/django), [Python runtime](https://vercel.com/docs/functions/runtimes/python).

## 5. Deploy backend and record its actual URL

After migrations and environment setup, deploy the reviewed backend revision manually. Inspect Python's actual patch, installed Django pin, native WSGI detection and automatic static output in build logs. .python-version selects a supported minor, not proof of a secure patch. Keep release BLOCKED if runtime patch/security is unresolved.

Obtain the actual provider-generated HTTPS production domain. Add it exactly to ALLOWED_HOSTS and backend CSRF trusted origins. Verify `/api/health/`, `/api/auth/csrf/`, unknown `/api/...` JSON404, HTTPS redirect, admin login and all admin CSS/JS. Unknown API must not return the React index. Check trusted TLS and no database details in failures. Native CDN/manifest behavior remains unverified until this actual deployment succeeds.

## 6. Finalize frontend routing using the real backend URL

The existing generator was run from frontend using the actual backend origin:

```powershell
node scripts/configure-vercel.mjs 'https://backend-eight-lac-nm6zfham0n.vercel.app'
node --test scripts/configure-vercel.checks.mjs
```

Phase11.3 corrects strict trailing-slash matching in frontend/vercel.json and its template. The first two rewrites explicitly match /api/:path*/ and /api/:path*, and both forward internally to https://backend-eight-lac-nm6zfham0n.vercel.app/api/:path*/. The following /:path* rewrite serves /index.html for SPA navigation; existing Vite static/index files remain unchanged. Both API input forms therefore reach Django's slash endpoints without a client redirect. All existing security/CSP header values are preserved, and identical private/no-store API headers cover both slash forms. Browser requests still use relative /api/; the hosted backend address belongs only in Vercel routing, not the browser API base or local Vite proxy.

Leave global trailingSlash unset: explicit API rewrites avoid global redirect normalization for mutations and leave SPA URLs unchanged. The original slashless destination reached Django's JSON404; original slash input matched neither strict API nor SPA rewrite and returned Vercel NOT_FOUND. Direct backend slash URLs already work. Only the frontend project central-medi-clinic needs the routing redeployment after reviewed publication. Source changes have not been automatically committed, pushed or deployed. Local matcher/fixture checks do not certify the actual post-deployment proxy; repeat the hosted checks below afterward. See the local PHASE11.3-INTEGRATION-FIX.md report for sanitized evidence.

The generator creates vercel.json exclusively and refuses to overwrite it. The command above is a record of generation and can be used on a checkout where the file is absent; do not rerun it over the reviewed generated file. If the real backend production origin changes later, review and regenerate routing deliberately. Keep vercel.template.json as the inactive reusable template. Publish the finalized generated file together with SOURCE-MANIFEST.txt and this runbook only after review; do not deploy the placeholder template.

## 7. Import/deploy the second Vercel project

Same reviewed private repository; root **frontend**, framework **Vite**, install **npm ci**, build **npm run build**, output **dist**, public environment **VITE_API_BASE_URL=/api/** only. Use a current supported patched Node22 LTS. Publish/deploy the reviewed real-URL configuration only after separate authorization. Obtain actual frontend production HTTPS origin and update backend CSRF_TRUSTED_ORIGINS exactly. Inspect observed Host behavior before adding any additional ALLOWED_HOSTS entry. Redeploy backend configuration if needed. Keep cookies host-only; do not add wildcard cookie domains or disable CSRF.

External rewrite must reach the intended backend without an interactive deployment-protection interstitial. Verify actual Hobby access/protection controls; do not embed a bypass credential in client code or source. API rewrite stays before SPA fallback; responses and errors must be private/no-store. Browser refresh on login/dashboard/inventory/archive routes must work; missing static files and CSP console errors need review.

For the actual frontend https://central-medi-clinic.vercel.app, verify these after frontend redeployment: /api/health/ →200 health JSON, /api/auth/csrf/ →200 with token/cookie behavior, /api/auth/me/ →403 authentication_required while logged out, and /login →usable sign-in form. Test the slashless variants too; they should transparently reach the same backend slash endpoints. Unknown /api/... must return Django JSON404, not the React index or a platform404.

Manual environment review, only if needed: backend project → Settings → Environment Variables → Production → CSRF_TRUSTED_ORIGINS should allow the frontend browser origin https://central-medi-clinic.vercel.app while preserving https://backend-eight-lac-nm6zfham0n.vercel.app for backend admin forms. Preserve any other deliberately trusted exact origins. The deployed value was not read/changed in Phase11.3. No additional ALLOWED_HOSTS entry is recommended without observing the real forwarded Host. Public JSON endpoints do not disclose it. Inspect private backend Logs/request details if available; do not add a public debug endpoint or wildcard. Keep all secrets/TLS/database values unchanged. An environment change, if actually necessary, requires a separate backend redeployment; this routing fix itself does not.

If deployed configuration differs from Git, inspect frontend project central-medi-clinic → Deployments → current Production deployment → Source/Git commit; compare with the reviewed source. Settings → Build and Deployment must use frontend root, Vite and the checked-in vercel.json, without an overriding slash redirect. Backend project backend → Logs can identify whether a proxied API request reached the function. CLI authentication and deployed routing manifests were unavailable locally; do not infer their contents or log cookie/token values.

## 8. Hosted security and functionality gates

Using disposable hosted accounts/items, check login, logout, me/protected routes, invalid credentials, missing/invalid CSRF, Secure+HttpOnly+SameSite cookies, cookie forwarding and absolute12h expiry. Verify admin forms/assets separately. Exercise inventory create/read/edit/archive/restore, filters/expiry/dashboard/refresh and simultaneous same/different-field edits (one commit, other stale412). Do not mutate the normal local item.

Official [request headers](https://vercel.com/docs/headers/request-headers) document Vercel's overwritten client IP and forwarded protocol. **Cross-project external rewrite preservation of the original client is not established by the local tests.** Check direct backend and frontend rewrite requests from two distinct clients, including spoofed x-forwarded-for, x-real-ip, x-vercel-forwarded-for and x-forwarded-proto. Use private temporary platform diagnostics; never expose raw identity/credentials through a public debug endpoint or permanent logs. Confirm native VERCEL marker, a single valid platform IP, scheme sanitation and stable distinct client boundaries. Missing/malformed identity returns generic503. If backend sees proxy egress/grouped IPs, keep release BLOCKED and resolve supported routing/identity within the $0 constraint; never trust an arbitrary header. No paid Enterprise trusted-proxy assumption is made.

Overlap failed requests across independent instances to confirm pair5/client20/900, username rotation protection, pair-only success reset and generic503 store failure without authenticated session. Check API/admin Cache-Control, Vercel-CDN-Cache-Control and actual CDN status: no public cache/HIT containing authenticated data. Check logs contain no request bodies, passwords, cookies or database URLs. Local concurrency tests are evidence of database locking, not these hosted forwarding assertions.

## 9. Monitor, clean counters and back up

Monitor both Vercel project usage dashboards and Neon CU-hours/storage/connections/transfer. Close idle authenticated tabs; no artificial keep-alive. Do not enable paid upgrades to bypass limits. Request-driven cleanup deletes at most100 counters older than expiry plus a full-window grace. At most10000 counter rows plus one guard are admitted. Capacity/store failure rejects login with503; cleanup is operational availability work, not a bypass.

For bounded maintenance, using the direct URL and private environment:

```powershell
& 'C:\PRIVATE\venv\Scripts\python.exe' manage.py cleanup_login_limits
```

Each run deletes at most1000 expired counters and skips locked rows. No public cleanup endpoint or paid scheduler was introduced. Keep an independent encrypted/access-controlled backup using installed supported PostgreSQL tools and the **direct** connection. Configure libpq credentials privately (PGSERVICE/PGPASSFILE or secure prompt), never a password-bearing CLI URL:

```powershell
pg_dump --format=custom --file='C:\PRIVATE\backups\clinic.dump'
pg_restore --list 'C:\PRIVATE\backups\clinic.dump'
```

Use a separate empty disposable database/connection for a full restore drill, verify migrations/constraints/counts/login and remove only disposable resources. Never restore over the normal database or assume Free includes sufficient backup retention. Document actual retention/deletion rules before release. Remove maintenance secrets from that shell when done.

## Current verification boundary

Local implementation/tests only. Vercel CLI build is NOT RUN when CLI/project metadata are unavailable; no account linking, temporary deployment or resources may be created to obtain a build result. All hosted deployment/Neon TLS/identity/usage/backup checks remain NOT RUN and release gates. Retained container instructions are an alternative, not the selected architecture.
