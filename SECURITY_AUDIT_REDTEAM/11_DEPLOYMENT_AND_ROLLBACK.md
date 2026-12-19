# 11_DEPLOYMENT_AND_ROLLBACK.md

## Proc?dure de d?ploiement (apr?s autorisation explicite)

### Pr?requis
1. Sauvegarde r?cente, compl?te et restaurable de PostgreSQL et `data/uploads`.
2. Espace disque suffisant (808 Go disponibles sur `/`).
3. Connexion d'administration SSH v?rifi?e.
4. Changements de sch?ma compatibles (aucune migration destructive).

### ?tapes
1. Cr?er une branche d?di?e : `security/redteam-hardening-YYYYMMDD`.
2. Appliquer les correctifs P0/P1 (CSP, ALLOWED_ORIGINS, HSTS, certificats).
3. Commiter et pousser sur la branche d?di?e (jamais sur `main` directement).
4. Ouvrir une Pull Request avec le rapport d'audit.
5. Apr?s validation, merger sur `main`.
6. Recharger Caddy : `docker compose --env-file deploy.env -f docker-compose.freedomain.yml up -d --force-recreate caddy`.
7. V?rifier les health checks : `/api/health`, `pg_isready`.
8. V?rifier les logs Caddy et backend.
9. Tester les fonctions principales (login, anomalies, upload, WebSocket).

### Rollback
1. `git revert <commit>` ou checkout du commit pr?c?dent sur `main`.
2. Recharger Caddy avec l'ancien Caddyfile.
3. V?rifier que les services sont de nouveau op?rationnels.

## Interdits pendant le d?ploiement
- Aucun `docker compose down` ou `docker system prune`.
- Aucun `DROP DATABASE` ou `TRUNCATE`.
- Aucun remplacement de secrets sans validation.
- Aucun changement de firewall, NAT, DNS, Tailscale.
- Aucun red?marrage du serveur Ubuntu.

Aucun d?ploiement n'a ?t? r?alis? sans autorisation explicite durant cette phase.
