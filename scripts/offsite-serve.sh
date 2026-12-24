#!/usr/bin/env bash
set -euo pipefail
BACKUP_DIR="/home/server/scooter-network/backups"
cmd="${SSH_ORIGINAL_COMMAND:-}"
case "$cmd" in
  LIST)
    find "$BACKUP_DIR" -maxdepth 1 -type f -name 'wilaya-backup-*.zip.enc*' -printf '%f %s\n' | sort
    ;;
  GET\ wilaya-backup-[0-9T-]*.zip.enc|GET\ wilaya-backup-[0-9T-]*.zip.enc.sha256)
    name="${cmd#GET }"
    file="$BACKUP_DIR/$name"
    if [ ! -f "$file" ]; then
      echo "NOT_FOUND" >&2
      exit 1
    fi
    cat "$file"
    ;;
  *)
    echo "COMMAND_NOT_ALLOWED" >&2
    exit 1
    ;;
esac
