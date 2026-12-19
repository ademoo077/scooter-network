#!/usr/bin/env bash
# Scooter Network - sauvegarde quotidienne chiffree (AES-256-GCM) via l'API applicative.
# Produit backups/wilaya-backup-<horodatage>.zip.enc + empreinte SHA-256, puis purge
# les archives plus anciennes que BACKUP_RETENTION_DAYS (30 jours par defaut).
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CALLER_DIR="$(pwd)"
cd "$ROOT_DIR"

BACKUP_DIR="${BACKUP_DIR:-$ROOT_DIR/backups}"
BACKEND_CONTAINER="${BACKUP_BACKEND_CONTAINER:-scooter-backend-1}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-30}"
LOCK_FILE="${BACKUP_LOCK_FILE:-/tmp/scooter-backup.lock}"

log() { printf '[%s] [backup] %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*"; }

case "$RETENTION_DAYS" in
  ''|*[!0-9]*) log "ERREUR: BACKUP_RETENTION_DAYS doit etre un entier positif."; exit 1 ;;
esac
if [ "$RETENTION_DAYS" -lt 1 ]; then
  log "ERREUR: BACKUP_RETENTION_DAYS doit etre superieur ou egal a 1."
  exit 1
fi

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR" 2>/dev/null || true

# Une seule sauvegarde a la fois (evite deux archives concurrentes).
exec 9>"$LOCK_FILE"
if ! flock -n 9; then
  log "Une sauvegarde est deja en cours, execution ignoree."
  exit 0
fi

running=$(docker inspect --format '{{.State.Running}}' "$BACKEND_CONTAINER" 2>/dev/null || echo false)
if [ "$running" != "true" ]; then
  log "ERREUR: le conteneur $BACKEND_CONTAINER n'est pas en cours d'execution."
  exit 1
fi

# Le script serveur/backup.ts cree un ZIP coherent (tables + photos), le chiffre
# avec BACKUP_ENCRYPTION_KEY (ou JWT_SECRET en repli) et ecrit dans /app/backups.
if ! output=$(docker exec "$BACKEND_CONTAINER" ./node_modules/.bin/tsx server/backup.ts 2>&1); then
  log "ECHEC: la sauvegarde applicative a echoue."
  printf '%s\n' "$output"
  exit 1
fi

archive_name=$(printf '%s\n' "$output" | grep -oE 'wilaya-backup-[0-9T-]+\.zip\.enc' | tail -n1 || true)
archive_path="$BACKUP_DIR/$archive_name"
if [ -z "$archive_name" ] || [ ! -s "$archive_path" ]; then
  log "ECHEC: archive introuvable ou vide apres execution."
  printf '%s\n' "$output"
  exit 1
fi

# Refuse toute archive non chiffree (un ZIP commence par les octets "PK").
magic=$(head -c 2 "$archive_path" | od -An -tx1 | tr -d ' \n')
if [ "$magic" = "504b" ]; then
  log "ECHEC: l'archive $archive_name ne semble pas chiffree (en-tete ZIP en clair)."
  exit 1
fi
if [ "$(stat -c '%s' "$archive_path")" -lt 1024 ]; then
  log "ECHEC: archive suspecte trop petite: $archive_name"
  exit 1
fi

( cd "$BACKUP_DIR" && sha256sum "$archive_name" > "$archive_name.sha256" )
chmod 600 "$archive_path" "$archive_path.sha256" 2>/dev/null || true

# Purge des archives et empreintes expirees.
find "$BACKUP_DIR" -maxdepth 1 -type f \
  \( -name 'wilaya-backup-*.zip.enc' -o -name 'wilaya-backup-*.zip.enc.sha256' \) \
  -mtime +"$RETENTION_DAYS" -delete

size=$(du -h "$archive_path" | awk '{print $1}')
log "OK: $archive_name ($size) chiffree + empreinte SHA-256. Retention: ${RETENTION_DAYS} jours."
