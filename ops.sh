#!/usr/bin/env bash
set -euo pipefail

# Scooter Network - outil d'exploitation (production / LAN / local / sync)
# Usage: ./ops.sh <commande> [options]

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

COMPOSE="docker compose"
if ! docker compose version >/dev/null 2>&1; then
  if command -v docker-compose >/dev/null 2>&1; then
    COMPOSE="docker-compose"
  else
    echo "[ERREUR] docker compose n'est pas disponible." >&2
    exit 1
  fi
fi

MODE="${MODE:-freedomain}" # freedomain (pile active) | prod (legacy) | lan | local
ENV_FILE="$ROOT_DIR/deploy.env"

compose_file() {
  case "$1" in
    freedomain) echo "$ROOT_DIR/docker-compose.freedomain.yml" ;;
    prod)  echo "$ROOT_DIR/docker-compose.prod.yml" ;;
    lan)   echo "$ROOT_DIR/docker-compose.lan.yml" ;;
    local) echo "$ROOT_DIR/docker-compose.yml" ;;
    *) echo "[ERREUR] Mode inconnu: $1 (attendu: freedomain|prod|lan|local)" >&2; exit 1 ;;
  esac
}

dc() {
  local mode="$1"; shift
  local file
  file="$(compose_file "$mode")"
  if [ "$mode" = "freedomain" ] || [ "$mode" = "prod" ]; then
    if [ ! -f "$ENV_FILE" ]; then
      echo "[ERREUR] $ENV_FILE introuvable." >&2
      echo "Copiez deploy.env.example vers deploy.env puis renseignez les valeurs:" >&2
      echo "  cp deploy.env.example deploy.env" >&2
      exit 1
    fi
    $COMPOSE --env-file "$ENV_FILE" -f "$file" "$@"
  else
    $COMPOSE -f "$file" "$@"
  fi
}

need_cmd() {
  command -v "$1" >/dev/null 2>&1 || { echo "[ERREUR] commande requise: $1" >&2; exit 1; }
}

cmd_help() {
  cat <<'HELP'
Scooter Network - ops.sh

Usage:
  ./ops.sh <commande> [mode] [-- options]

Modes:
  freedomain (défaut) docker-compose.freedomain.yml + deploy.env
                      pile ACTIVE : Caddy HTTP privé sur :8443 derrière Tailscale Funnel
  prod                docker-compose.prod.yml (variante autonome historique, non active)
  lan                 docker-compose.lan.yml  (réseau local HTTP)
  local               docker-compose.yml      (dev/local)

Commandes:
  help                         Afficher cette aide
  status [mode]                État des conteneurs
  up [mode]                    Build + démarrage
  down [mode]                  Arrêt des conteneurs (données conservées)
  restart [mode]               Redémarrage
  logs [mode] [service...]     Logs (suivi)
  build [mode]                 Build des images
  deploy [mode]                Déploiement (down si nécessaire + up --build + status + health)
  health [mode]                Vérifie /api/health
  sync                         Synchronisation git (fetch + pull --ff-only) sur le repo courant
  sync-remote                  Affiche l'état git (remote/branche/modifs)
  backup                       Sauvegarde chiffrée AES-256-GCM (scripts/backup.sh) dans ./backups
  verify-backup                Vérifie empreinte SHA-256 + déchiffrement de la dernière sauvegarde
  restore [fichier] [--verify|--yes]  Restaure une sauvegarde chiffrée (--verify = test sans écriture)
  check                        Vérifications rapides (docker, fichiers, env, git)
  shell [mode] [service]       Shell dans un conteneur (backend par défaut)

Exemples:
  ./ops.sh deploy freedomain
  ./ops.sh deploy lan
  ./ops.sh status prod
  ./ops.sh logs prod backend
  ./ops.sh sync
  ./ops.sh backup
  ./ops.sh health lan

Notes:
  - Modes freedomain/prod: nécessitent deploy.env (copie de deploy.env.example).
  - Les données sont dans ./data (postgres, uploads, caddy). Ne pas supprimer.
  - "sync" ne force jamais un merge destructif: utilise --ff-only.
HELP
}

cmd_check() {
  echo "== Vérifications =="
  echo "Dossier: $ROOT_DIR"
  echo "Docker:  $($COMPOSE version --short 2>/dev/null || echo 'indisponible')"
  echo
  echo "Fichiers compose:"
  for f in docker-compose.freedomain.yml docker-compose.yml docker-compose.lan.yml docker-compose.prod.yml docker-compose.modem.yml docker-compose.https.yml; do
    if [ -f "$f" ]; then echo "  [OK] $f"; else echo "  [--] $f"; fi
  done
  echo
  if [ -f deploy.env ]; then
    echo "  [OK] deploy.env présent"
  else
    echo "  [!!] deploy.env absent (requis pour prod) -> cp deploy.env.example deploy.env"
  fi
  echo
  echo "Git:"
  if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    echo "  Branche: $(git rev-parse --abbrev-ref HEAD)"
    echo "  Remote:  $(git remote get-url origin 2>/dev/null || echo 'aucun')"
    local changes
    changes=$(git status --porcelain | wc -l | tr -d ' ')
    echo "  Modifs locales: $changes"
  else
    echo "  (pas un dépôt git)"
  fi
  echo
  echo "Ports en écoute (80/443/3000) si ss disponible:"
  if command -v ss >/dev/null 2>&1; then
    ss -ltnp | grep -E ':(80|443|3000)\s' || echo "  (aucun)"
  else
    echo "  (ss non disponible)"
  fi
}

health_url_for_mode() {
  case "$1" in
    freedomain|prod)
      if [ -f "$ENV_FILE" ]; then
        local public_url domain
        public_url=$(grep -E '^APP_URL=' "$ENV_FILE" | tail -n1 | cut -d= -f2- | tr -d '\r" ' | sed 's:/*$::')
        if [ -n "$public_url" ]; then
          echo "${public_url}/api/health"
          return
        fi
        domain=$(grep -E '^DOMAIN=' "$ENV_FILE" | tail -n1 | cut -d= -f2- | tr -d '\r" ')
        if [ -n "$domain" ] && [ "$domain" != "https://" ] && [ "$domain" != "http://" ]; then
          echo "https://${domain}/api/health"
          return
        fi
      fi
      echo "https://localhost/api/health"
      ;;
    lan)
      local ip
      ip=$(hostname -I 2>/dev/null | awk '{print $1}')
      if [ -n "$ip" ]; then echo "http://${ip}/api/health"; else echo "http://localhost/api/health"; fi
      ;;
    local)
      echo "http://localhost:3000/api/health"
      ;;
  esac
}

cmd_health() {
  local mode="${1:-$MODE}"
  local url
  url="$(health_url_for_mode "$mode")"
  echo "== Health check ($mode) =="
  echo "URL: $url"
  if command -v curl >/dev/null 2>&1; then
    curl -fsS -k "$url" && echo || { echo "[ERREUR] health check échoué" >&2; exit 1; }
  elif command -v wget >/dev/null 2>&1; then
    wget -qO- --no-check-certificate "$url" && echo || { echo "[ERREUR] health check échoué" >&2; exit 1; }
  else
    echo "[ERREUR] curl ou wget requis pour health check" >&2
    exit 1
  fi
}

cmd_status() {
  local mode="${1:-$MODE}"
  echo "== Status ($mode) =="
  dc "$mode" ps
}

cmd_up() {
  local mode="${1:-$MODE}"
  echo "== Démarrage ($mode) =="
  dc "$mode" up -d --build
  dc "$mode" ps
}

cmd_down() {
  local mode="${1:-$MODE}"
  echo "== Arrêt ($mode) =="
  dc "$mode" down
}

cmd_restart() {
  local mode="${1:-$MODE}"
  echo "== Redémarrage ($mode) =="
  dc "$mode" restart
  dc "$mode" ps
}

cmd_logs() {
  local mode="${1:-$MODE}"
  shift || true
  echo "== Logs ($mode) =="
  if [ "$#" -gt 0 ]; then
    dc "$mode" logs -f --tail=200 "$@"
  else
    dc "$mode" logs -f --tail=200
  fi
}

cmd_build() {
  local mode="${1:-$MODE}"
  echo "== Build ($mode) =="
  dc "$mode" build
}

cmd_deploy() {
  local mode="${1:-$MODE}"
  echo "== Déploiement ($mode) =="
  echo "Date: $(date -Is)"
  echo
  # For LAN/local, stop the other common stack to avoid port conflicts on 80.
  if [ "$mode" = "lan" ]; then
    echo "[info] Arrêt de la pile docker-compose.yml (port 80) si active..."
    $COMPOSE -f "$ROOT_DIR/docker-compose.yml" down >/dev/null 2>&1 || true
  fi
  dc "$mode" up -d --build --remove-orphans
  echo
  dc "$mode" ps
  echo
  echo "[info] Attente démarrage backend..."
  sleep 5
  if [ "$mode" = "prod" ] || [ "$mode" = "freedomain" ]; then
    # Internal health check via backend container if running
    local backend_id
    backend_id=$(dc "$mode" ps -q backend 2>/dev/null || true)
    if [ -n "$backend_id" ]; then
      echo "[info] Health interne backend:"
      docker exec "$backend_id" node -e "fetch('http://127.0.0.1:3000/api/health').then(async r=>{console.log(await r.text()); process.exit(r.ok?0:1)}).catch(e=>{console.error(e.message); process.exit(1)})" || true
    fi
  else
    cmd_health "$mode" || true
  fi
  echo
  echo "== Déploiement terminé ($mode) =="
}

cmd_sync() {
  echo "== Synchronisation git =="
  need_cmd git
  if ! git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    echo "[ERREUR] $ROOT_DIR n'est pas un dépôt git." >&2
    exit 1
  fi
  local branch
  branch=$(git rev-parse --abbrev-ref HEAD)
  echo "Branche: $branch"
  echo "Remote:  $(git remote get-url origin 2>/dev/null || echo 'aucun')"
  echo
  echo "[1/3] fetch..."
  git fetch --prune origin
  echo
  echo "[2/3] état..."
  git status --short --branch
  echo
  local changes
  changes=$(git status --porcelain | wc -l | tr -d ' ')
  if [ "$changes" != "0" ]; then
    echo "[ATTENTION] Modifications locales détectées ($changes)."
    echo "Le pull --ff-only n'est pas lancé automatiquement pour éviter un conflit."
    echo "Options: commit/stash tes changements, puis relance ./ops.sh sync"
    exit 2
  fi
  echo "[3/3] pull --ff-only..."
  git pull --ff-only origin "$branch"
  echo
  echo "== Sync terminé =="
}

cmd_sync_remote() {
  echo "== État git =="
  need_cmd git
  git remote -v || true
  echo
  git status --short --branch || true
  echo
  echo "Dernier commit:"
  git log -1 --oneline --decorate 2>/dev/null || true
}

cmd_backup() {
  echo "== Backup =="
  "$ROOT_DIR/scripts/backup.sh"
}

cmd_shell() {
  local mode="${1:-$MODE}"
  local service="${2:-backend}"
  echo "== Shell ($mode/$service) =="
  dc "$mode" exec "$service" sh
}

main() {
  local cmd="${1:-help}"
  shift || true
  case "$cmd" in
    help|-h|--help) cmd_help ;;
    check)           cmd_check ;;
    status)          cmd_status "${1:-$MODE}" ;;
    up)              cmd_up "${1:-$MODE}" ;;
    down)            cmd_down "${1:-$MODE}" ;;
    restart)         cmd_restart "${1:-$MODE}" ;;
    logs)            cmd_logs "${1:-$MODE}" "${@:2}" ;;
    build)           cmd_build "${1:-$MODE}" ;;
    deploy)          cmd_deploy "${1:-$MODE}" ;;
    health)          cmd_health "${1:-$MODE}" ;;
    sync)            cmd_sync ;;
    sync-remote|sync-status) cmd_sync_remote ;;
    backup)          cmd_backup ;;
    verify-backup)   "$ROOT_DIR/scripts/verify-backup.sh" ;;
    restore)         "$ROOT_DIR/scripts/restore.sh" "${@:2}" ;;
    shell)           cmd_shell "${1:-$MODE}" "${2:-backend}" ;;
    *)
      echo "[ERREUR] Commande inconnue: $cmd" >&2
      echo "Utilise: ./ops.sh help" >&2
      exit 1
      ;;
  esac
}

main "$@"
