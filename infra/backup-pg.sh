#!/usr/bin/env bash
set -euo pipefail

# Daily PostgreSQL 16 backup with 14-copy retention for Greyhawk VTT 3.0
# Usage (from project root or cron):
#   ./infra/backup-pg.sh
# Optional env overrides:
#   COMPOSE_FILE=docker-compose.prod.yml
#   ENV_FILE=.env
#   BACKUP_DIR=./backups
#   KEEP_DAYS=14

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

COMPOSE_FILE="${COMPOSE_FILE:-${PROJECT_ROOT}/docker-compose.prod.yml}"
ENV_FILE="${ENV_FILE:-${PROJECT_ROOT}/.env}"
BACKUP_DIR="${BACKUP_DIR:-${PROJECT_ROOT}/backups}"
KEEP_COPIES="${KEEP_COPIES:-14}"

if [[ -f "${ENV_FILE}" ]]; then
  set -a
  # shellcheck disable=SC1090
  source "${ENV_FILE}"
  set +a
fi

POSTGRES_USER="${POSTGRES_USER:-greyhawk}"
POSTGRES_DB="${POSTGRES_DB:-greyhawk_vtt}"

mkdir -p "${BACKUP_DIR}"

CONTAINER_ID="$(docker compose -f "${COMPOSE_FILE}" ps -q postgres)"
if [[ -z "${CONTAINER_ID}" ]]; then
  echo "[backup-pg] ERROR: postgres container is not running (compose: ${COMPOSE_FILE})" >&2
  exit 1
fi

TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT_FILE="${BACKUP_DIR}/greyhawk_${TIMESTAMP}.dump"
TMP_FILE="${OUT_FILE}.tmp"

echo "[backup-pg] Dumping ${POSTGRES_DB} from container ${CONTAINER_ID}..."
docker exec "${CONTAINER_ID}" pg_dump -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" -Fc > "${TMP_FILE}"
mv "${TMP_FILE}" "${OUT_FILE}"

SIZE_BYTES="$(wc -c < "${OUT_FILE}")"
echo "[backup-pg] Saved ${OUT_FILE} (${SIZE_BYTES} bytes)"

# Rotate backups: keep the latest KEEP_COPIES *.dump files
mapfile -t DUMPS < <(ls -1t "${BACKUP_DIR}"/greyhawk_*.dump 2>/dev/null || true)
if (( ${#DUMPS[@]} > KEEP_COPIES )); then
  for OLD_DUMP in "${DUMPS[@]:KEEP_COPIES}"; do
    rm -f "${OLD_DUMP}"
    echo "[backup-pg] Removed old backup: ${OLD_DUMP}"
  done
fi
