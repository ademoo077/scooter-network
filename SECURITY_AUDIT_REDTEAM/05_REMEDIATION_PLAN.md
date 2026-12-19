# 05_REMEDIATION_PLAN.md

## P0 ? Imm?diat (avant d?ploiement)
1. Remplacer `Content-Security-Policy-Report-Only` par `Content-Security-Policy` dans `Caddyfile` (apr?s tests de staging).
2. D?finir `ALLOWED_ORIGINS=https://scooter-network.tail9ac582.ts.net` dans `deploy.env`.
3. Passer la redirection `:80` de `301` ? `308` et ajouter `Strict-Transport-Security`.

## P1 ? Court terme
4. Remplacer certificats auto-sign?s par certificat valide (ACME/Let's Encrypt ou PKI interne).
5. S?parer proprement Caddy (port 443) et Tailscale Funnel pour ?viter le conflit de terminaison TLS.
6. Auditer RBAC/IDOL sur toutes les routes sensibles (anomalies, utilisateurs, photos, exports).
7. V?rifier la r?vocation WebSocket apr?s logout/d?sactivation de compte.

## P2 ? Moyen terme
8. Verrouiller le lockfile unique (`package-lock.json` ou `bun.lock`, pas les deux).
9. Ex?cuter `npm audit --omit=dev` et qualifier les CVE.
10. Chiffrer les sauvegardes et tester la restauration hors production.

## D?ploiement
- Aucune action sur `main` sans autorisation explicite.
- Branche d?di?e requise : `security/redteam-hardening-YYYYMMDD`.
- Pull Request avec rapport avant merge.
- Rollback document? avant tout red?marrage de production.
