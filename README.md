# Central Medi Clinic

A responsive pharmaceutical inventory and expiry management system built with React, TypeScript, Django REST Framework and PostgreSQL. The frontend and backend share this repository and can be built/deployed independently. The recommended GitHub visibility is **private**. Licensing and ownership remain decisions for the project owner; no public open-source license is granted by this repository preparation.

The application supports session-based sign-in, protected routes, six-field pharmaceutical records, search/filter/pagination, soft archive/restore, expiry monitoring, bounded dashboard previews and coordinated refresh. Expiry dates and classifications come from the backend. Counts represent records, not numerical stock quantities. Expires Today is a warning, not a dispensing decision.

## Structure and requirements

```text
backend/                    Django, REST APIs, migrations, tests and Gunicorn config
frontend/                   React/TypeScript, Vite, tests and hosting template
.github/workflows/          Manual validation workflow; no deployment
ENVIRONMENT.md              Exact supported environment inputs
DEPLOYMENT-CHECKLIST.md      Hosting requirements and release gates
BACKUP-RESTORE.md            Backup and separate restore procedures
GITHUB-PREPARATION.md        Owner review and subsequent upload commands
SOURCE-MANIFEST.txt          Explicit proposed application commit paths
```

Use patched supported Python 3.13 and Node 22 LTS runtimes, npm compatible with the existing lockfile, and PostgreSQL for production. Local verification used Python 3.13.9, Node 22.14.0, npm 11.2.0 and Django 5.2.19 in the preserved running development venv; the candidate requirements/container use security patch 5.2.20. These local patch versions are not a production security certification. PostgreSQL 17.4 passed the earlier isolated backend suite; select a current patched supported PostgreSQL release for hosting. See the [runtime and hosting checklist](DEPLOYMENT-CHECKLIST.md) for current patch requirements.

## Install locally on Windows PowerShell

From a fresh clone, enter backend and create an isolated Python environment:

```powershell
Set-Location backend
py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

For a new placeholder .env only, generate a secret without printing it:

```powershell
.\.venv\Scripts\python.exe -c "from pathlib import Path; import secrets; p=Path('.env'); s=p.read_text(); marker='SECRET_KEY=replace-with-a-generated-secret-key'; assert marker in s, 'Existing configured secret: leave it unchanged'; p.write_text(s.replace(marker, 'SECRET_KEY='+secrets.token_urlsafe(64)))"
```

Keep existing secrets/accounts intact. Local DEBUG=True is for development only. Omitting DATABASE_URL uses backend/db.sqlite3. On a fresh installation, apply the existing migrations (including eight seeded categories) and create an administrator interactively:

```powershell
.\.venv\Scripts\python.exe manage.py migrate
.\.venv\Scripts\python.exe manage.py createsuperuser
```

Create an active **non-staff** pharmacy account using the Django admin Users page, or an interactive shell; never put its password into a command line, source or README:

```powershell
.\.venv\Scripts\python.exe manage.py shell
```

```python
from getpass import getpass
from django.contrib.auth import get_user_model
username = input('Pharmacy username: ').strip()
password = getpass('New pharmacy password: ')
from django.contrib.auth.password_validation import validate_password
User = get_user_model()
user = User(username=username, is_active=True, is_staff=False, is_superuser=False)
validate_password(password, user=user)
user.set_password(password)
user.full_clean()
user.save()
del password
```

Choose a unique username; do not run account creation to reset an existing user. No public registration or default account is provided. Admin account-management access must be restricted to authorized administrators.

Install the frontend reproducibly in another terminal from the repository root:

```powershell
Set-Location frontend
npm ci
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

Review [ENVIRONMENT.md](ENVIRONMENT.md) before changing environment values. Never store backend credentials in frontend VITE_ variables.

## Start and check locally

Inspect listeners and command lines before starting. Reuse healthy project servers, preserve user-managed processes, avoid duplicate instances and never bypass Vite locks. Windows on the verified workstation excludes port 9000; the checked local backend default is **19001**. Port availability can change; do not delete OS reservations as a workaround.

Backend terminal, from backend:

```powershell
.\.venv\Scripts\python.exe manage.py runserver 127.0.0.1:19001
```

Frontend terminal, from frontend:

```powershell
npm run dev
```

Open [the application](http://localhost:5173) and [Django admin](http://127.0.0.1:19001/admin/). Use localhost consistently for browser application access. localhost and 127.0.0.1 have different host-only cookie scopes.

```powershell
Invoke-RestMethod http://127.0.0.1:19001/api/health/
Invoke-RestMethod http://localhost:5173/api/health/
```

Both return status=ok when Django is running. Vite retains host localhost, port 5173, strictPort=true, React/Tailwind plugins and /api/ changeOrigin proxy options. Both development and preview use LOCAL_API_PROXY_TARGET, default http://127.0.0.1:19001. Keep VITE_API_BASE_URL=/api/. To choose another verified free local backend port, change that server-side proxy value and the Django address together, then intentionally restart Vite. Local proxy settings do not configure cloud routing or the production backend PORT.

## Security and conditional mutations

Django sessions remain server-side; session cookies are HttpOnly and SameSite=Lax, with an absolute 12-hour default lifetime. Unsafe requests require CSRF protection. Production enables Secure cookies and HTTPS redirect. CORS/origins and trusted proxy configuration are explicit; leave scheme/header trust disabled until a restricted trusted ingress has been proved. Vercel uses PostgreSQL row-locked shared account/client limits, bounded counters and fail-closed store handling. Original-client forwarding across both projects remains a hosted gate. Single-process Gunicorn mode forces one worker/thread; it is not a distributed limiter.

All item representations include read-only record_version. Single-record success responses carry the corresponding ETag. Send that exact strong token as If-Match for PATCH, PUT, archive DELETE and restore POST. Missing precondition returns 428; malformed/weak/wildcard/multiple tokens 400; stale version 412; recognized write contention 409. Atomic model-level conditional updates prevent silent lost writes, including admin edits and signed bulk archive/restore confirmation. No schema migration was needed for version metadata.

Conflicts retain unsaved form values. Retrieve latest is read-only; explicitly review the latest record before deliberately saving again. Untouched fields adopt reviewed values, dirty fields remain. Unsafe requests are never automatically replayed. Do not use QuerySet.update/bulk_update as pharmaceutical mutation paths.

## Verification and CI

Run from backend:

```powershell
.\.venv\Scripts\python.exe -m pip check
.\.venv\Scripts\python.exe manage.py check
.\.venv\Scripts\python.exe manage.py makemigrations --check --dry-run
.\.venv\Scripts\python.exe manage.py test --noinput
```

Run from frontend:

```powershell
npm run typecheck
npm run lint
npm run format:check
npm test
npm run build
```

The retained baseline is **226 backend + 226 frontend = 452 unique tests** (all 440 baseline cases plus 12 deployment tests). Backend coverage includes concurrency, authentication/CSRF, expiry and rollback. The inventory create regression now explicitly waits for the queued list request and its deferred response rather than assuming a route success notice means refetch completed. Existing assertions remain and rendered-record verification is stronger. jsdom concurrency is bounded to two workers while file isolation and existing timeout limits remain intact.

The manual-only [validation workflow](.github/workflows/validate.yml) uses separate frontend/backend jobs, isolated CI SQLite settings, immutable action commits, read-only permissions and no production credentials or deployment steps. Its hosted execution is **NOT RUN** until the owner uploads/approves running it. Check plan/minute limits first. The existing pinned backend requirements were installed into a disposable environment and npm ci was checked in a separate clean directory, leaving normal dependencies untouched. Linux/hosted behavior still needs verification.

## Vercel / Neon deployment preparation

Selected architecture: personal non-commercial portfolio, two Vercel Hobby projects (frontend and native Django backend), Neon Free PostgreSQL, provider-generated HTTPS domains and target monthly cost $0. Northflank, Render and Railway are no longer selected. Follow [VERCEL-DEPLOYMENT.md](VERCEL-DEPLOYMENT.md) for the exact manual sequence, [ENVIRONMENT.md](ENVIRONMENT.md) for actual variables, [FREE-HOSTING-PLAN.md](FREE-HOSTING-PLAN.md) for cost limits and [DEPLOYMENT-CHECKLIST.md](DEPLOYMENT-CHECKLIST.md) for release gates.

Backend root is backend; native Django detects manage.py and config.wsgi.application, using DJANGO_SETTINGS_MODULE=config.vercel and supported Python3.13. Django5.2.20 and all requirements pins are preserved. Native collectstatic/CDN serves admin assets; explicit collectstatic uses secretless build settings, while discovery needs the configured runtime environment. No Gunicorn/runserver/Docker startup, live DB query or migration during static collection.

Runtime uses Neon pooled DATABASE_URL with verify-full TLS/system roots, zero persistent connections, no server-side cursors and no automatic prepared statements. Use a direct connection for controlled migrations and backups. The new accounts0001 migration adds shared login counters; apply only to isolated/hosted databases deliberately. Normal local SQLite has not been migrated. Shared row locks enforce pair5/client20/fixed900-second windows across instances; success clears pair only, store/capacity failure returns generic503 and cleanup/storage are bounded. Local development retains its previous cache mode.

Frontend root is frontend, Vite, npm ci, npm run build, output dist and VITE_API_BASE_URL=/api/. The existing vercel.template.json is inactive. Once the real backend URL exists, run node scripts/configure-vercel.mjs with that actual HTTPS origin and review the generated vercel.json before separately approving its publication. API rewrites precede SPA fallback, with no-store and existing CSP/security headers. No active fabricated-host rewrite is included.

All452 baseline tests remain. Focused serverless tests add real PostgreSQL overlap, hard-cap/cleanup, fail-closed/session-commit and deployment policy coverage. Run node --test scripts/configure-vercel.checks.mjs from frontend for the separate Node routing checks. See local PHASE11.2A-REPORT.md for executed totals and limitations.

Hosted Vercel build, cross-project IP/HTTPS spoof resistance, cookie/CSRF forwarding, real CA validation, static CDN, free quotas and backup/restore remain release gates. The platform IP header must be validated; never substitute arbitrary forwarded headers. HSTS stays zero pending domain validation. This is portfolio preparation, not approval for real clinic use.

Dockerfile, .dockerignore, deploy/entrypoint.sh, config.container, WhiteNoise and Gunicorn remain a working alternative, with backend/container.env.example. The pinned container build remains docker build --tag central-medi-clinic:test .; it is not used by native Vercel. Inject secrets only at runtime and migrate deliberately. The manual CI container check remains opt-in and no hosted workflow was triggered.

No cloud account/resource, deployment, commit, staging or push is performed by this phase. Current source still needs separately authorized reviewed publication. Historical PHASE reports and verification evidence remain local/ignored. No database, existing account/password hash, owner item, backup, secret or diagnostic belongs in SOURCE-MANIFEST.txt.
