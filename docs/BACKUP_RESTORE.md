# MarketForge — PostgreSQL Backup & Restore Guide

## Targets (Invite-Only Launch)
- **RPO (Recovery Point Objective):** ≤ 24 hours (daily automated backup; recommended hourly WAL or managed PITR once live).
- **RTO (Recovery Time Objective):** ≤ 30 minutes on a fresh Postgres 16 container.
- **Retention:** 14 days local (`scripts/backup-db.sh`); copy encrypted backups off-host (S3/B2/GCS with SSE/KMS or `age`/`gpg` encryption).

## Required Environment
Both scripts fail fast if `DB_PASSWORD` is unset. Set in `.env` (never commit `.env`):
```bash
export DB_NAME=marketforge
export DB_USERNAME=marketforge_user
export DB_PASSWORD=<strong-password>
```

## Taking a Backup
```bash
./scripts/backup-db.sh ./backups
```
Creates `./backups/marketforge_YYYYMMDD_HHMMSS.sql.gz` using `pg_dump --clean --if-exists --no-owner --no-privileges` and prunes local archives older than 14 days.

## Restoring a Backup (Destructive)
1. Stop the backend container (`docker compose stop backend`) to prevent writes during restore.
2. Run:
   ```bash
   ./scripts/restore-db.sh ./backups/marketforge_YYYYMMDD_HHMMSS.sql.gz
   ```
3. Verify schema + critical financial row counts and ledger balance:
   ```sql
   SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name;
   SELECT COUNT(*) AS users FROM users;
   SELECT COUNT(*) AS orders FROM orders;
   SELECT entry_type, SUM(amount) FROM financial_ledger_entries GROUP BY entry_type;
   ```
   Confirm `DEBIT` sum equals `CREDIT` sum.
4. Restart the backend (`docker compose start backend`) and check `/actuator/health/readiness`.

## Recommended Cron Schedule
```cron
0 3 * * * cd /srv/marketforge && ./scripts/backup-db.sh /var/backups/marketforge >> /var/log/marketforge-backup.log 2>&1
```

## Restore Drill Verification
Perform this drill before launch and monthly thereafter using an isolated PostgreSQL 16 container:
1. Start a fresh `postgres:16-alpine` container (`mf-restore-drill`).
2. Seed sample schema/rows (or load a real backup file).
3. Dump with `pg_dump --clean --if-exists --no-owner --no-privileges | gzip -9 > drill.sql.gz`.
4. Restore into a separate empty database (`marketforge_restore_test`) with `gunzip -c drill.sql.gz | psql -v ON_ERROR_STOP=1`.
5. Compare row counts and ledger sums between source and restored databases, then remove the drill container.
