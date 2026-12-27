# Politique de Sécurité

## Signalement de vulnérabilité

Merci de signaler toute faille de sécurité de manière responsable avant toute divulgation publique.

## Mesures appliquées
- Isolation réseau Docker (backend interne, base PostgreSQL non exposée)
- Conteneurs applicatifs non-root (`node` UID 1000 pour `backend`, `nginx-unprivileged` port 8080 pour `frontend`) avec `cap_drop: ALL` et `no-new-privileges:true`
- Rotation des secrets, validation stricte au démarrage en production (`JWT_SECRET`, `ANALYTICS_SALT`, `DATABASE_URL`) et protection `.gitignore`
- Synchronisation auditée et sauvegardes quotidiennes chiffrées hors serveur (`pg_dump` + `data/uploads`)

## Permissions hôte (Linux)
Le backend s'exécute avec l'UID/GID `1000:1000`. Avant le premier démarrage sur Linux, attribuez les droits au dossier des photos :

```bash
mkdir -p ./data/uploads && sudo chown -R 1000:1000 ./data/uploads
```

## Sauvegarde quotidienne et copie hors serveur
Planifiez chaque nuit (cron ou Planificateur de tâches) un export cohérent de PostgreSQL et des photos, suivi d'une copie hors du serveur (stockage externe, NAS ou bucket chiffré) :

Les fichiers compose créent la base `untitled` avec l'utilisateur `postgres`. Remplacez `docker-compose.prod.yml` par le fichier compose réellement utilisé sur le serveur.

```bash
# Exemple cron Linux (02h30 chaque nuit)
30 2 * * * cd /chemin/vers/scooter-network && docker compose --env-file deploy.env -f docker-compose.prod.yml exec -T db pg_dump -U postgres -Fc untitled > /var/backups/scooter/db-$(date +\%F).dump && tar -czf /var/backups/scooter/uploads-$(date +\%F).tar.gz ./data/uploads && rclone copy /var/backups/scooter remote:scooter-backups/
```

Vérifiez régulièrement qu'un dump se restaure (`pg_restore --list fichier.dump` au minimum).

