#!/usr/bin/env bash
# Read-only health and security check of a running deployment.
# Nothing is modified: no restart, no write, no secret value is printed.
#
# Usage (from the project directory on the server):
#   bash scripts/prod-readonly-check.sh [compose-file] [env-file]
#   bash scripts/prod-readonly-check.sh docker-compose.prod.yml deploy.env > check.txt 2>&1
set -u

COMPOSE_FILE="${1:-docker-compose.prod.yml}"
ENV_FILE="${2:-deploy.env}"
DB_NAME="${DB_NAME:-untitled}"

DC=(docker compose -f "$COMPOSE_FILE")
[ -f "$ENV_FILE" ] && DC=(docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE")

section() { printf '\n===== %s =====\n' "$1"; }
psql_ro() {
  "${DC[@]}" exec -T db psql -U postgres -d "$DB_NAME" -X -A -F ' | ' \
    -c "SET default_transaction_read_only = on;" -c "$1" 2>&1
}

section "Machine"
date -u +"%Y-%m-%d %H:%M:%S UTC"
uptime
free -m
df -h / "$(pwd)" 2>/dev/null | sort -u

section "Conteneurs"
"${DC[@]}" ps
docker stats --no-stream --format 'table {{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}\t{{.MemPerc}}' 2>/dev/null

section "Configuration backend (valeurs secrètes masquées)"
"${DC[@]}" exec -T backend node -e '
  const e = process.env;
  const len = (k) => (e[k] || "").length;
  console.log("NODE_ENV               =", e.NODE_ENV || "(vide)");
  console.log("APP_URL                =", e.APP_URL || "(VIDE : injection Host possible)");
  console.log("FORCE_HTTPS            =", e.FORCE_HTTPS || "(défaut)");
  console.log("ALLOWED_ORIGINS        =", e.ALLOWED_ORIGINS || "(vide)");
  console.log("JWT_SECRET longueur    =", len("JWT_SECRET"), len("JWT_SECRET") >= 32 ? "OK" : "TROP COURT");
  console.log("ANALYTICS_SALT longueur=", len("ANALYTICS_SALT"), len("ANALYTICS_SALT") >= 32 ? "OK" : "TROP COURT");
  console.log("ADMIN_INITIAL_PASSWORD =", len("ADMIN_INITIAL_PASSWORD") ? "DÉFINI (à vider après la 1re connexion)" : "vide");
  console.log("GEMINI_API_KEY         =", len("GEMINI_API_KEY") ? "défini" : "vide");
' 2>&1

section "Santé API et en-têtes"
"${DC[@]}" exec -T backend node -e '
  (async () => {
    const t0 = Date.now();
    const h = await fetch("http://127.0.0.1:3000/api/health");
    console.log("/api/health", h.status, (Date.now() - t0) + " ms", await h.text());
    const r = await fetch("http://127.0.0.1:3000/robots.txt", {
      headers: { "X-Forwarded-Host": "evil.example" },
    });
    const body = await r.text();
    console.log("Injection X-Forwarded-Host :", body.includes("evil.example") ? "VULNÉRABLE" : "non reflété (OK)");
  })().catch((e) => console.log("échec:", e.message));
' 2>&1

section "Base de données : taille et volumes"
psql_ro "SELECT pg_size_pretty(pg_database_size(current_database())) AS taille_base;"
psql_ro "SELECT relname AS table_name, n_live_tup AS lignes, pg_size_pretty(pg_total_relation_size(relid)) AS taille
         FROM pg_stat_user_tables ORDER BY pg_total_relation_size(relid) DESC LIMIT 15;"

section "Base de données : connexions"
psql_ro "SELECT state, count(*) FROM pg_stat_activity WHERE datname = current_database() GROUP BY state;"
psql_ro "SHOW max_connections;"

section "Base de données : tables sans index utilisés (seq scans élevés)"
psql_ro "SELECT relname, seq_scan, idx_scan, n_live_tup FROM pg_stat_user_tables
         WHERE n_live_tup > 1000 ORDER BY seq_scan DESC LIMIT 10;"

section "Base de données : requêtes les plus lentes (si pg_stat_statements est actif)"
psql_ro "SELECT round(mean_exec_time::numeric, 1) AS ms_moy, calls, round(total_exec_time::numeric) AS ms_total,
                left(regexp_replace(query, '\s+', ' ', 'g'), 120) AS requete
         FROM pg_stat_statements ORDER BY total_exec_time DESC LIMIT 10;" \
  | sed 's/^ERROR:.*pg_stat_statements.*/(extension pg_stat_statements non installée)/'

section "Sécurité : comptes"
psql_ro "SELECT role, count(*) AS comptes, sum(CASE WHEN must_change_password = 1 THEN 1 ELSE 0 END) AS mdp_a_changer,
                sum(CASE WHEN active = 1 THEN 1 ELSE 0 END) AS actifs
         FROM users GROUP BY role ORDER BY role;"
psql_ro "SELECT count(*) AS cles_en_echec_24h, sum(count) AS echecs_24h,
                count(*) FILTER (WHERE locked_until > now()) AS verrouilles_maintenant
         FROM login_attempts WHERE updated_at > now() - interval '24 hours';"

section "Sauvegardes"
ls -lht backups/ 2>/dev/null | head -8 || echo "(pas de dossier backups/ ici)"
crontab -l 2>/dev/null | grep -i -E "pg_dump|backup" || echo "(aucune tâche cron de sauvegarde trouvée pour $(whoami))"

section "Erreurs backend (dernières 24 h)"
"${DC[@]}" logs --since 24h backend 2>&1 | grep -ciE "error|exception|unhandled" | sed 's/^/lignes d’erreur : /'
"${DC[@]}" logs --since 24h backend 2>&1 | grep -iE "error|exception|unhandled" | tail -15

section "Fin"
echo "Aucune modification effectuée."
