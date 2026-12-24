#!/usr/bin/env bash
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"
BACKUP_DIR="${BACKUP_DIR:-$ROOT_DIR/backups}"
BACKEND_CONTAINER="${BACKUP_BACKEND_CONTAINER:-scooter-backend-1}"
LOG_FILE="${LOG_FILE:-$ROOT_DIR/logs/verify-backup.log}"
log() { printf '[%s] [verify-backup] %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*" >> "$LOG_FILE"; }

latest=$(find "$BACKUP_DIR" -maxdepth 1 -type f -name 'wilaya-backup-*.zip.enc' -printf '%T@ %p\n' | sort -nr | head -n1 | cut -d' ' -f2-)
if [ -z "$latest" ]; then
  log "ERREUR: aucune sauvegarde trouvee."
  exit 1
fi
name=$(basename "$latest")
if [ ! -f "$BACKUP_DIR/$name.sha256" ]; then
  log "ERREUR: empreinte SHA-256 absente pour $name."
  exit 1
fi
( cd "$BACKUP_DIR" && sha256sum -c "$name.sha256" >/dev/null )
docker cp "$latest" "$BACKEND_CONTAINER:/tmp/scooter-verify.enc" >/dev/null
set +e
out=$(docker exec "$BACKEND_CONTAINER" ./node_modules/.bin/tsx server/restore.ts /tmp/scooter-verify.enc --verify 2>&1)
rc=$?
docker exec "$BACKEND_CONTAINER" rm -f /tmp/scooter-verify.enc >/dev/null 2>&1 || true
set -e
if [ "$rc" -ne 0 ]; then
  log "ECHEC: $name ($out)"
  exit 1
fi
log "OK: $name ($out)"
