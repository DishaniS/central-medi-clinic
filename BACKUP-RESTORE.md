# Backup and recovery

Backups contain confidential inventory, account/password-hash and session information. Restrict OS/storage access, encrypt off-host copies, keep keys separately and never upload them to Git. The ignore rules are not access control. No backup scheduler was installed in Phase 10.

## SQLite: consistent backup, separate restore

Use the SQLite online backup API through the new management command; do not copy an actively written DB file with Explorer/copy. From the repository backend directory, with the intended local environment selected:

```powershell
New-Item -ItemType Directory -Force ..\backups | Out-Null
$backupStamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backupFile = Join-Path ..\backups "inventory-$backupStamp.sqlite3"
.\.venv\Scripts\python.exe manage.py backup_database --output $backupFile
Get-FileHash -Algorithm SHA256 -LiteralPath $backupFile
```

The configured database is opened read-only and copied consistently. Integrity and foreign-key checks must pass; counts are reported without identities. The command uses exclusive destination creation and refuses existing files or the configured DB as the destination. Save the hash and a protected audit record of time, environment, schema/migrations and non-sensitive counts.

Test recovery into a distinct new file:

```powershell
$restoreFile = Join-Path ..\backups "restore-check-$backupStamp.sqlite3"
.\.venv\Scripts\python.exe manage.py backup_database --source-backup $backupFile --output $restoreFile
```

Check schema/migration state, categories, accounts and pharmaceutical values against the backup snapshot, not against a later-changing live DB. Point a separate isolated process at the restored file and repeat authenticated reads and representative writes. Do not overwrite db.sqlite3 or switch a running clinic service as a recovery test. A real cutover needs an approved maintenance window, stopped writers, a final consistent backup, verified replacement, secret/session review and rollback plan. This task did not perform a normal-database recovery or cutover.

Actual Phase 10 result: the command backed up a separate migrated fixture DB with 1 temporary user, 8 categories and 101 items, then restored into a new file. Schema/counts, PRAGMA integrity_check and foreign_key_check agreed. Later browser tests added another fixture; that later 102-item state is not the earlier backup's comparison point. Unit tests also cover corrupt input, source/destination equality, overwrite rejection and Windows handle closure. The detailed fixture evidence is retained locally and excluded from the proposed repository upload.

## PostgreSQL: dump and restore a new database

Use a current supported patched server and compatible patched client utilities. The local functional test used the existing PostgreSQL 17.4 binaries; it does not approve that older minor version for production. PostgreSQL recommends current minor releases: [version policy](https://www.postgresql.org/support/versioning/).

Supply PGHOST, PGPORT, PGUSER, PGDATABASE and PGPASSFILE through an approved secret environment/file. The password file must have owner-only access (0600 on Unix, equivalent restricted Windows ACL); do not place a password in a command line, repository or shared log. A hosting backup service must be separately verified after provider selection.

The following are operator procedure examples, not commands executed against a production database. BACKUP_PATH and RESTORE_DB must identify an approved private destination and a new isolated database:

```sh
pg_dump --format=custom --file="$BACKUP_PATH" "$PGDATABASE"
createdb "$RESTORE_DB"
pg_restore --exit-on-error --no-owner --no-privileges --dbname="$RESTORE_DB" "$BACKUP_PATH"
psql --dbname="$RESTORE_DB" -c 'SELECT count(*) FROM inventory_category;'
psql --dbname="$RESTORE_DB" -c 'SELECT count(*) FROM inventory_pharmaceuticalitem;'
psql --dbname="$RESTORE_DB" -c 'SELECT count(*) FROM auth_user;'
```

Stop on any nonzero result. Verify migration rows, constraints/indexes, sampled complete record values, authentication/CSRF, summary invariants, archive/restore and conditional writes using a separate restored application. Assess ownership/grants explicitly: --no-owner/--no-privileges does not recreate the desired production least-privilege access policy automatically. Protect dumps, session data and restore credentials; agree whether sessions should be invalidated during an actual recovery.

Actual Phase 10 result: a disposable loopback-only cluster was migrated; pg_dump custom format and pg_restore into a different new DB succeeded. Temporary users/categories/item metadata and migrations agreed. The full backend suite passed on that local PostgreSQL engine, including independent-connection overlap tests. Cluster, dumps and generated credentials were stopped/removed. No existing PostgreSQL database or normal SQLite DB was overwritten. Detailed PostgreSQL verification evidence is retained locally and excluded from upload.

## Operational policy to approve before clinic use

Suggested starting schedule: encrypted off-host backup nightly, an additional backup before migrations/release/cutover, and a monthly isolated restore drill. This is a recommendation, not an installed scheduler. The clinic must approve recovery-point/recovery-time objectives, retention, data location, key custody and deletion policy. Monitor failures and retained-copy availability, and record a completed restore with representative pharmacy-user workflows. Hosted backup availability, restore permissions, retention and recovery time remain release gates even though local procedures passed.
