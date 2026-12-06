# Owner review and GitHub upload preparation

Recommended repository name: central-medi-clinic. Recommended visibility: **private**. Suggested description: A secure, responsive pharmaceutical inventory and expiry management system built with React, TypeScript, Django REST Framework and PostgreSQL.

An origin remote is already configured. Do not initialize a replacement repository or add/replace the remote blindly. Confirm its owner, URL and private visibility in GitHub before authorizing upload. Repository visibility could not be verified by the unauthenticated metadata request; a successful Git read is not visibility evidence. Licensing/ownership remain the owner's decision; no public open-source license was added.

## Current state after the approved Phase 11.1 upload

The reviewed 170-file upload completed as commit 9ca174cbfb9d8960cc3d607339e92a396dd1669a on codex/repository-preparation. That branch already exists; do not run the initial branch-creation command again. Main has not been merged. Phase 11.2A finalizes the local Vercel/Neon proposal at 197 source paths; it does not authorize another stage/commit/push. Obtain a fresh owner review/approval, inspect current branch/remotes/divergence and the exact manifest before any subsequent upload. Generate and review frontend/vercel.json only after the actual backend exists, then add that real routing file to a newly reviewed manifest. The initial-upload sequence below is historical procedure, not an instruction to repeat the completed upload.

## Proposed commit contents

SOURCE-MANIFEST.txt is the explicit relative-path list recommended for the application commit, including itself. It includes backend/frontend source and tests, the existing Django migrations, environment/deployment templates, package/requirements pins, the original branding assets, this README/runbooks, the environment inventory and the manual CI workflow. The list is generated from reviewed nonignored source paths, not from a blanket git add . command. Review every listed path and diff before staging; binary assets require separate visual/hash review. A manifest is not a secret detector.

Historical PHASE reports are retained locally but ignored, along with verification evidence. They contain machine paths, process information and internal diagnostics that are unnecessary for source hosting. Real .env files, account/database files/password hashes, SQLite sidecars, dumps/backups, keys/password files, virtualenvs, node_modules, generated dist/staticfiles, Vite caches, disposable clusters/settings/credentials, temporary junctions and screenshots/logs are excluded. Do not add them with -f.

No source is staged by this preparation. The current main branch's reachable history and proposed source were reviewed, and additional local tooling refs were scanned separately. Local checkpoint refs contain prior reports/evidence; do not push these refs, use --mirror, or publish all refs. Ignore rules cannot remove a secret already committed. If one is found, rotate it, determine exposure and agree history remediation before upload; do not automatically rewrite history.

## Verification before staging

- Re-run the required backend and frontend checks from README using isolated test databases. Confirm the owner/user-managed servers and normal DB are preserved.
- Run a maintained secret scanner on the proposed source export and the history reachable from the proposed push. This preparation used checksum-verified Gitleaks plus supplemental pattern/exact-known-secret review; findings/limitations are recorded locally. Tooling checks cannot guarantee discovery of every possible secret.
- Inspect templates for placeholders only and inspect the frontend build for local backend URLs/secrets. Never put credentials into VITE_ inputs.
- Compare the approved manifest with git ls-files --cached --others --exclude-standard and any newly added files. Re-review changed source since approval; do not assume an old scan approves later additions.
- Confirm CI minute limits and read-only permissions. The manual workflow has no automatic deployment. Hosted workflow execution and provider selection are not complete. The workflow must be integrated into the default branch before GitHub exposes manual dispatch normally.

## Exact subsequent commands — proposal only

Run these from the repository root **only after the owner reviews the actual content and explicitly approves upload**. These commands were not executed by this phase. The remote is already present; verify it before proceeding:

```powershell
git status --short
git remote -v
git fetch origin main
git log --oneline HEAD..origin/main
```

If remote main has advanced, stop and reconcile the changes with the owner; do not reset or force-push. Once synchronized and the proposed content remains approved:

```powershell
git switch -c codex/repository-preparation
git --literal-pathspecs add --pathspec-from-file=SOURCE-MANIFEST.txt
git diff --cached --check
git diff --cached --name-status
git diff --cached --stat
git diff --cached
```

Inspect the actual staged result and re-scan it. If any unintended/sensitive file appears, stop and correct the proposal rather than committing. Only after the staged review is approved:

```powershell
git commit -m "Prepare Central Medi Clinic application repository"
git push --dry-run origin HEAD:refs/heads/codex/repository-preparation
git push --set-upstream origin HEAD:refs/heads/codex/repository-preparation
```

This uploads a review branch, not an automatic merge/deployment. Use an owner-reviewed draft pull request and run the approved manual validation workflow after appropriate default-branch integration. Do not push to main automatically. Review any Git author identity configured by the owner; do not invent one or embed authentication tokens in a remote URL/command. Authentication should use the owner's approved Git credential manager. No remote resource creation, paid plan, deployment or production database provisioning is part of these commands.
