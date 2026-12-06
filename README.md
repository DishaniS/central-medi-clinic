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

Use patched supported Python 3.13 and Node 22 LTS runtimes, npm compatible with the existing lockfile, and PostgreSQL for production. Local verification used Python 3.13.9, Node 22.14.0, npm 11.2.0 and Django 5.2.19. These local patch versions are not a production security certification. PostgreSQL 17.4 passed the earlier isolated backend suite; select a current patched supported PostgreSQL release for hosting. See the [runtime and hosting checklist](DEPLOYMENT-CHECKLIST.md) for current patch requirements.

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

Django sessions remain server-side; session cookies are HttpOnly and SameSite=Lax, with an absolute 12-hour default lifetime. Unsafe requests require CSRF protection. Production enables Secure cookies and HTTPS redirect. CORS/origins and trusted proxy configuration are explicit; leave scheme/header trust disabled until a restricted trusted ingress has been proved. Account/client login limits remain process-local unless verified distributed ingress enforcement is supplied. Single-process Gunicorn mode forces one worker/thread; it is not a distributed limiter.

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

The retained baseline is **214 backend + 226 frontend = 440 unique tests**. Backend coverage includes concurrency, authentication/CSRF, expiry and rollback. The inventory create regression now explicitly waits for the queued list request and its deferred response rather than assuming a route success notice means refetch completed. Existing assertions remain and rendered-record verification is stronger. jsdom concurrency is bounded to two workers while file isolation and existing timeout limits remain intact.

The manual-only [validation workflow](.github/workflows/validate.yml) uses separate frontend/backend jobs, isolated CI SQLite settings, immutable action commits, read-only permissions and no production credentials or deployment steps. Its hosted execution is **NOT RUN** until the owner uploads/approves running it. Check plan/minute limits first. The existing pinned backend requirements were installed into a disposable environment and npm ci was checked in a separate clean directory, leaving normal dependencies untouched. Linux/hosted behavior still needs verification.

## Deployment preparation and limitations

The intended architecture is a private GitHub monorepo, independently hosted React build, Django/Gunicorn backend and persistent managed PostgreSQL, behind HTTPS and same-origin /api/ forwarding. Hosting selection is a separate decision; no provider, free plan, commercial eligibility or backup guarantee is assumed.

Backend production requires DEBUG=False, a generated secret, explicit allowed hosts, exact HTTPS CSRF origins, PostgreSQL and explicit login-rate-limit mode. Gunicorn binds to the provider's PORT; the local port 19001 is not a production port. Collect Django admin static files and configure an actual static service/route: Gunicorn alone does not serve them. The health route remains /api/health/; production HTTP requests redirect to HTTPS.

frontend/vercel.template.json remains an **unselected-provider template**, with its existing non-routable backend placeholder, API-first rewrites, SPA fallback, no-store API headers and CSP/security headers. Do not copy it to an active deployment configuration until the real backend/provider is selected. Production assets use relative /api/ requests; Vite dev/preview proxies are not cloud proxies.

Repository preparation does not certify production use. Required gates include patched runtimes/dependencies, Linux/hosted CI, real HTTPS/proxy/cookie/CSRF behavior, PostgreSQL roles/TLS/constraints/concurrency, distributed rate enforcement if scaled, admin static delivery, backup/restore, monitoring, hosting terms, native/mobile/accessibility checks and pharmacy acceptance of expiry-day handling. HSTS remains opt-in after HTTPS/domain-scope validation; its Django deployment warning must not be silently suppressed.

Read [DEPLOYMENT-CHECKLIST.md](DEPLOYMENT-CHECKLIST.md), [BACKUP-RESTORE.md](BACKUP-RESTORE.md) and [GITHUB-PREPARATION.md](GITHUB-PREPARATION.md) before release. Historical phase reports and verification evidence remain local and ignored because they contain machine/process diagnostics; they are not part of the proposed source upload. No real database, accounts, password hashes, backups, secrets, screenshots, generated dependency tree or build output belongs in GitHub.
