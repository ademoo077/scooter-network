#!/usr/bin/env bash
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"
BACKUP_DIR="${BACKUP_DIR:-$ROOT_DIR/backups}"
BACKEND_CONTAINER="${BACKUP_BACKEND_CONTAINER:-scooter-backend-1}"
VERIFY_ONLY=0
CONFIRM=0
FILE=""
for arg in "$@"; do
  case "$arg" in
    --verify) VERIFY_ONLY=1 ;;
    --yes) CONFIRM=1 ;;
    *) FILE="$arg" ;;
  esac
done
if [ -z "$FILE" ]; then
  FILE=$(find "$BACKUP_DIR" -maxdepth 1 -type f -name 'wilaya-backup-*.zip.enc' -printf '%T@ %p\n' | sort -nr | head -n1 | cut -d' ' -f2-)
fi
if [ -z "$FILE" ] || [ ! -f "$FILE" ]; then
  echo "Sauvegarde introuvable: $FILE" >&2
  exit 1
fi
name=$(basename "$FILE")
if [ ! -f "$BACKUP_DIR/$name.sha256" ]; then
  echo "Empreinte SHA-256 absente pour $name" >&2
  exit 1
fi
( cd "$BACKUP_DIR" && sha256sum -c "$name.sha256" )
if [ "$VERIFY_ONLY" -eq 0 ] && [ "$CONFIRM" -ne 1 ]; then
  echo "Restauration destructive. Relancer avec --yes pour confirmer, ou --verify pour tester sans modifier la DB." >&2
  exit 1
fi
docker cp "$FILE" "$BACKEND_CONTAINER:/tmp/scooter-restore.enc" >/dev/null
set +e
args="/tmp/scooter-restore.enc"
[ "$VERIFY_ONLY" -eq 1 ] && args="$args --verify"
out=$(docker exec "$BACKEND_CONTAINER" ./node_modules/.bin/tsx server/restore.ts $args 2>&1)
rc=$?
docker exec "$BACKEND_CONTAINER" rm -f /tmp/scooter-restore.enc >/dev/null 2>&1 || true
set -e
printf '%s\n' "$out"
exit "$rc"
