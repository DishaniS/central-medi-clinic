# Deployment preparation and release checklist

This is a preparation checklist, not authorization to create hosting, pay for services, push or deploy. The owner selects hosting in the next phase. Repository preparation and production clinic readiness are different gates.

## Repository review before owner-approved upload

- Use a private monorepo with backend and frontend deployed independently. Confirm ownership/licensing; no public license is assumed.
- Review SOURCE-MANIFEST.txt and the exact proposed source export. Exclude real environments, DBs/password hashes, backups/dumps, dependencies/builds, local settings, cluster directories, historical diagnostic reports and verification artifacts.
- Check git status, branch, history, remotes and index. Ignore rules do not remove tracked/history data. Scan intended files and reachable history with a maintained secret scanner; rotate any exposed credential and agree remediation before upload. Do not rewrite history automatically.
- Use the explicit approved manifest for staging; never git add . indiscriminately. Review staged names, diff/stat, binary assets and secret findings before commit. Do not push tooling checkpoint refs or use mirror/force push.
- Confirm the existing remote belongs to the intended owner and is private. A configured URL, local remote-tracking ref or successful read does not prove visibility. Check remote main again before any later push and handle divergence without overwriting history.
- The manual-only validation workflow has read-only permissions, pinned actions, isolated test settings and no deployment. Review private-repository CI minute/billing limits before running. Hosted execution is NOT RUN until the owner invokes it.

## Runtime/dependency selection

Use currently supported patched versions; recheck at provider selection and each release. Existing package/requirements pins were not upgraded in repository preparation.

| Component  | Local/baseline evidence                       | Hosting requirement                                                                                                                              |
| ---------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Python     | 3.13.9                                        | Latest supported patched 3.13; security-only branch needs provider patch availability, or separately test migration to a newer supported branch  |
| Django     | 5.2.19, pinned                                | 5.2 LTS remains supported; official page lists 5.2.20 at review, so assess/apply that patch in an isolated follow-up before production           |
| Node/npm   | Node 22.14.0, npm 11.2.0                      | Current patched supported Node 22 LTS for initial compatibility; test any newer LTS independently; respect lockfile/npm compatibility            |
| PostgreSQL | Earlier isolated suite/restore passed on 17.4 | Current patched supported PostgreSQL, preferably latest 17.x for least major-version change; 17.12 listed at review, recheck before provisioning |

Sources checked for this review: [Python lifecycle](https://devguide.python.org/versions/), [Django supported releases](https://www.djangoproject.com/download/), [Node releases](https://nodejs.org/en/about/previous-releases), [PostgreSQL version policy](https://www.postgresql.org/support/versioning/). Passing package advisory scans does not certify old runtime patches. No global runtime upgrade was made. The prepared CI selects supported Python 3.13/Node 22 lines; record resolved patches when it actually runs.

- Reproduce frontend with npm ci and backend with pinned requirements in fresh isolated environments. A clean install of exact pins is reproducible package selection, not a full hash-locked Python supply-chain guarantee; hash locking can be added after Linux artifacts are selected.
- Run npm audit (full and runtime), pip check and maintained Python advisory assessment before release. Review findings; do not blindly force upgrades. Verify compatibility after any security patch.
- Verify Linux Gunicorn execution with selected runtime/wheels. Windows checks are not Linux startup evidence.

## Hosting requirements (provider decision pending)

- Terms permitting the intended clinic/commercial use; region/data handling, availability and support acceptable to the owner. Do not assume a hobby/free plan is suitable.
- Persistent managed PostgreSQL with storage retention, connection limits, TLS certificate/hostname validation, export access and tested backup/restore. No free-database durability or backup promise is assumed.
- HTTPS with custom-domain/certificate lifecycle and an API proxy that preserves multiple Set-Cookie headers, request cookies, CSRF/If-Match headers, statuses and safe no-store behavior.
- Adequate measured CPU/memory for the application and tests, health checks, logs/alerts and rollback. No capacity/SLA has been certified from local benchmarks.
- A real Django admin static-file service/route. collectstatic prepares files; Gunicorn does not serve them automatically. No WhiteNoise/static package was added.

## Backend environment and production database

- Supply actual variables from ENVIRONMENT.md using the backend secret manager. DEBUG=False, generated SECRET_KEY, exact ALLOWED_HOSTS/HTTPS CSRF origins, restricted/empty CORS, PostgreSQL DATABASE_URL and explicit AUTH_RATE_LIMIT_MODE are mandatory.
- Use provider PORT with gunicorn config.wsgi:application -c gunicorn.conf.py from backend. The local 19001 default belongs only to local runserver/Vite, never cloud port assumptions.
- Create a **new isolated staging database first**, with dedicated migration/admin and least-privilege runtime roles. Use provider TLS/CA instructions; verify actual encryption and hostname/certificate checks.
- Apply existing migrations using the approved one-off deployment command; verify eight seeded categories, unique constraints and expiry-after-manufacture constraint. No new schema migration was introduced here.
- Create production admin interactively with createsuperuser; create an active non-staff pharmacy account through authorized admin/interactive input. Do not place passwords in shell history, command flags, fixtures or source. Never point CI/test commands at production.
- Test complete workflow, overlapping mutations, rollback and archive/restore on the selected PostgreSQL engine/roles. Missing If-Match=428, invalid=400, stale=412, recognized contention=409. Preserve no automatic unsafe retry.
- Verify generic production errors, health over HTTPS, authentication/CSRF and absolute session expiry. Run check --deploy with real production values. HSTS=0 remains a deliberate warning/gate; enable only after HTTPS/domain-scope validation, without blindly including subdomains/preload.

## Proxy, cookies, frontend and static assets

- Keep VITE_API_BASE_URL=/api/. LOCAL_API_PROXY_TARGET is local development/preview only. Confirm built browser assets contain no local backend address or secret.
- Keep frontend/vercel.template.json inactive until provider/backend selection. Preserve its existing non-routable placeholder, API-first rewrites, no-store authenticated API policy, SPA fallback, CSP and security headers; do not fabricate a production hostname.
- Verify real deep links, branding/favicon, assets and CSP. Existing status styles need style-src unsafe-inline; scripts do not permit inline/eval. Local compatibility does not prove actual hosted headers.
- Verify session/CSRF cookie forwarding/rotation/deletion, Secure/HttpOnly/Lax/host-only scope, logout/old-cookie rejection and untrusted-Origin/missing-token denial over the actual HTTPS architecture. Distinguish CSRF/permission failure from session expiry.
- Leave TRUST_PROXY_HTTPS=False and TRUSTED_PROXY_IPS empty until the real ingress is restricted and overwrites spoofable forwarding headers. TRUSTED_PROXY_IPS governs limiter client identity; it does not independently restrict scheme-header trust.
- Run collectstatic --noinput and configure/test the chosen admin static route; no assumption that local collection equals hosted delivery.

## Rate limits, backups and acceptance

- single-process mode forces one worker/thread and process-local counters, which reset on restart. It is a temporary conservative topology, not a distributed rate limiter.
- Multiple workers/replicas require trusted-ingress only after strict distributed enforcement and actual client identity/forwarding boundaries are independently verified. Shared storage alone does not prove atomic check/authenticate/increment.
- Test concurrent login limits, generic failures, 429/503 behavior, successful-login reset and cache failure; never log request bodies/passwords/cookies/tokens.
- Approve retention, RPO/RTO, key custody and incident ownership. Test off-host backup and restoration into a different database; see BACKUP-RESTORE.md. No backup schedule was installed automatically.
- Complete native focus/visibility/offline/online, 200% zoom, physical mobile/desktop, independent browser profiles, assistive-technology/contrast/reflow and overnight Colombo rollover/resume checks. Deterministic automated coverage is not a complete accessibility/physical-device certification.
- Obtain pharmacy-user acceptance of expiry-day handling. No patient, billing, sales, batch or dispensing module is introduced.

Repository source review can be completed before hosting selection. Actual hosted testing remains BLOCKED until infrastructure/secrets/TLS are configured. Actual clinic production use remains BLOCKED until hosted regressions, operations and user acceptance pass. No hosting purchase, deployment or automatic production workflow is authorized by this document.
