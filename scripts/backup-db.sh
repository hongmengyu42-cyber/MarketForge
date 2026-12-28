#!/usr/bin/env bash
set -euo pipefail

# ═══════════════════════════════════════════════════════════════════
# MarketForge — Automated PostgreSQL Backup Script
# Usage: ./scripts/backup-db.sh [BACKUP_DIR]
# ═══════════════════════════════════════════════════════════════════

if [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  source .env
  set +a
fi

BACKUP_DIR="${1:-./backups}"
TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
BACKUP_FILE="${BACKUP_DIR}/marketforge_${TIMESTAMP}.sql.gz"
CONTAINER_NAME="marketforge-postgres"
DB_NAME="${DB_NAME:-marketforge}"
DB_USER="${DB_USERNAME:-marketforge}"
DB_PASS="${DB_PASSWORD:?DB_PASSWORD must be set (in environment or .env)}"

mkdir -p "${BACKUP_DIR}"

echo "[$(date +'%T')] Starting PostgreSQL backup for '${DB_NAME}'..."

if ! docker ps --format '{{.Names}}' | grep -q "^${CONTAINER_NAME}$"; then
  echo "Error: Container '${CONTAINER_NAME}' is not running."
  exit 1
fi

docker exec -e PGPASSWORD="${DB_PASS}" "${CONTAINER_NAME}" pg_dump \
  -U "${DB_USER}" \
  -d "${DB_NAME}" \
  --clean \
  --if-exists \
  --no-owner \
  --no-privileges | gzip -9 > "${BACKUP_FILE}"

FILESIZE=$(du -h "${BACKUP_FILE}" | cut -f1)
echo "Backup created at: ${BACKUP_FILE} (${FILESIZE})"

# Auto-prune backups older than 14 days
echo "Purging backups older than 14 days..."
find "${BACKUP_DIR}" -name "marketforge_*.sql.gz" -type f -mtime +14 -delete
echo "Backup job completed successfully."
