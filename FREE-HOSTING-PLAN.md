# Selected portfolio hosting plan

The selected architecture is two Vercel Hobby projects (React frontend and native Django backend) plus one Neon Free PostgreSQL project. This is a personal, non-commercial portfolio demonstration with synthetic data and a target bill of **$0**. Northflank, Render and Railway are not selected. Historical phase reports remain unchanged.

The browser uses the frontend HTTPS origin and /api/; Vercel rewrites API traffic to the backend HTTPS origin. Database sessions and shared login counters live in Neon. No local SQLite data, existing account or pharmaceutical item is transferred. The private repository remains [DishaniS/central-medi-clinic](https://github.com/DishaniS/central-medi-clinic); these local changes need separate reviewed publication.

[Vercel Hobby](https://vercel.com/docs/plans/hobby) and [fair-use rules](https://vercel.com/docs/limits/fair-use-guidelines) must cover the owner's use/account. [Neon pricing](https://neon.com/pricing), checked 2026-12-06, advertises Free at $0, no credit card, 100 CU-hours/month/project and 1 GB/project. Recheck signup/dashboard terms before creating anything. Do not select paid resources or automatic upgrades. Alerts are not hard spending caps. At a free limit, pause testing or accept suspension.

Native [Vercel Django](https://vercel.com/docs/frameworks/full-stack/django) uses backend/manage.py and config/wsgi.py with automatic static collection/CDN. Python3.13 is selected; actual patched version must be inspected in deployment logs. Django5.2.20 and all existing pins remain. Frontend settings: frontend root, Vite, npm ci, npm run build, dist. Follow [manual setup](VERCEL-DEPLOYMENT.md) and [environment inventory](ENVIRONMENT.md).

Choose the nearest mutually available free region after checking actual account availability. Cold starts, connections, requests, compute, transfer, builds and storage remain finite. Existing authenticated 60-second inventory polling can keep Neon awake; close unused tabs. Do not add public keep-alives. Monitor both Vercel projects and Neon together.

Two-project original-client IP preservation, HTTPS sanitation, cookie forwarding, CSRF Host/Origin behavior, deployment protection, admin CDN files and actual Neon CA validation are hosted release gates. Incorrect shared proxy identity may group visitors and reduce availability. Never substitute an arbitrary browser header to bypass the identity gate.

Retained alternative: root Dockerfile, .dockerignore, deploy/entrypoint.sh, config.container, WhiteNoise and Gunicorn; see backend/container.env.example. These are not the Vercel startup process. Alternative single-process limiting still requires one worker/thread/replica.

No hosted resource, backup retention or ongoing free eligibility is verified. Use access-controlled direct-connection exports and separate restore drills. This portfolio preparation does not authorize real clinic operations.
