# Vercel / Neon release gates

Scope: personal non-commercial portfolio, synthetic data, two Vercel Hobby projects plus Neon Free; target$0. Follow [VERCEL-DEPLOYMENT.md](VERCEL-DEPLOYMENT.md). This checklist does not itself authorize provisioning, publication or deployment.

| Gate | Required evidence |
| --- | --- |
| Source | Owner-reviewed manifest publication; exact commit; no DB/env/backups/credentials/reports |
| Eligibility/budget | Actual Hobby/Free eligibility, quotas/regions, no paid resource or automatic upgrade |
| Runtime | Native Django under backend; config.wsgi.application; supported patched Python3.13 logs; Django5.2.20 |
| Static | Automatic Vercel collection/CDN, runtime manifest, anonymous admin CSS/JS200; no DB use during static collection |
| Database | New Neon only, pooled runtime/direct maintenance, trusted CA+verify-full, actual patch, least-privilege grants |
| Schema | Controlled direct migrate includes accounts0001; existing constraints/eight seeds; no SQLite import |
| Session/CSRF | Secure/HttpOnly host-only cookies forwarded; absolute12h; login/logout/me; invalid CSRF rejected; admin forms |
| Identity | Direct/rewritten scheme+IP spoof checks; stable original-client boundaries across projects |
| Limiter | Independent overlapping instances obey5/20/900; success pair reset only; failures503; cap/cleanup |
| Frontend | Real backend URL generated/reviewed; API before SPA; refresh/no-store/CSP; unknown API not index.html |
| Inventory | Disposable hosted CRUD/archive/restore/filter/expiry/dashboard; stale overlapping edits412, one commit |
| Cache/privacy | No API public cache/CDN HIT, cookies not stripped, no credentials/body in logs/assets |
| Recovery/usage | Direct pg_dump, separate restore drill, retention/access controls; monitor both Vercel and Neon quotas |

Local tests cannot certify real Vercel headers, runtime patch, CDN, eligibility or Neon TLS. See PHASE11.2A-REPORT.md for actual executed results. Skipped SQLite locking cases are not distributed concurrency evidence.

Vercel CLI build and all hosted checks are NOT RUN until available/authorized. Cross-project IP forwarding and native discovery/static behavior require actual native build checks. Unresolved trust/security/paid-plan gates block release.

Docker/WhiteNoise/Gunicorn remain an alternative. Northflank/Render/Railway are not selected; historical PHASE reports remain unedited. HSTS stays zero pending domain validation, and its Django deployment warning must remain disclosed. Real clinic operations are outside this portfolio release.
