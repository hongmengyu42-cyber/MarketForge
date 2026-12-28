#!/usr/bin/env bash
set -euo pipefail

# ═══════════════════════════════════════════════════════════════════
# MarketForge — PostgreSQL Restore Script
# Usage: ./scripts/restore-db.sh <PATH_TO_BACKUP_FILE.sql.gz>
# ═══════════════════════════════════════════════════════════════════

if [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  source .env
  set +a
fi

if [ $# -lt 1 ]; then
  echo "Usage: $0 <path_to_backup.sql.gz>"
  exit 1
fi

BACKUP_FILE="$1"
CONTAINER_NAME="marketforge-postgres"
DB_NAME="${DB_NAME:-marketforge}"
DB_USER="${DB_USERNAME:-marketforge}"
DB_PASS="${DB_PASSWORD:?DB_PASSWORD must be set (in environment or .env)}"

if [ ! -f "${BACKUP_FILE}" ]; then
  echo "Error: File '${BACKUP_FILE}' not found."
  exit 1
fi

echo "WARNING: This will overwrite existing tables in '${DB_NAME}'."
read -r -p "Type 'yes' to proceed: " CONFIRM
if [ "${CONFIRM}" != "yes" ]; then
  echo "Restoration aborted."
  exit 0
fi

echo "Restoring '${BACKUP_FILE}' into '${CONTAINER_NAME}'..."

if [[ "${BACKUP_FILE}" == *.gz ]]; then
  gunzip -c "${BACKUP_FILE}" | docker exec -i -e PGPASSWORD="${DB_PASS}" "${CONTAINER_NAME}" \
    psql -v ON_ERROR_STOP=1 -U "${DB_USER}" -d "${DB_NAME}"
else
  cat "${BACKUP_FILE}" | docker exec -i -e PGPASSWORD="${DB_PASS}" "${CONTAINER_NAME}" \
    psql -v ON_ERROR_STOP=1 -U "${DB_USER}" -d "${DB_NAME}"
fi

echo "Database successfully restored from ${BACKUP_FILE}."
