#!/usr/bin/env bash
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-./backups}"
CONTAINER_NAME="${POSTGRES_CONTAINER:-job-search-postgres}"
DB_USER="${POSTGRES_USER:-jobagent}"
DB_NAME="${POSTGRES_DB:-job_search_agent}"
TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
OUT_FILE="${BACKUP_DIR}/job_search_${TIMESTAMP}.sql.gz"

mkdir -p "${BACKUP_DIR}"
docker exec "${CONTAINER_NAME}" pg_dump -U "${DB_USER}" -d "${DB_NAME}" --no-owner --no-acl | gzip > "${OUT_FILE}"
echo "Backup created: ${OUT_FILE}"
