# 13_SECRET_GIT_HISTORY.md ? SN-RED-007 : Secrets dans l'historique Git

## Constat
Le fichier `deploy.env.example` est suivi par Git et a contenu, dans les commits suivants, des secrets en clair :
- `34728cf` ? `POSTGRES_PASSWORD=ChangeMeAlnum2026`, `JWT_SECRET=remplacez-par-un-secret-aleatoire-de-64-caracteres`, `ADMIN_INITIAL_PASSWORD=dexdexdex1`, `DUCKDNS_TOKEN=remplacez-par-votre-token-duckdns`
- `1a5c59d` ? valeurs similaires
- `9f7365a` ? valeurs similaires

M?me si les valeurs sont vides dans la version actuelle, elles restent accessibles via `git log -p`.

## Impact
Tout attaquant pouvant cloner le d?p?t peut r?cup?rer ces secrets historiques. Si les m?mes secrets sont encore utilis?s en production, il y a compromission imm?diate.

## Correction requise
1. **R??crire l'historique Git** avec `git filter-repo` pour remplacer toutes les valeurs par `[REDACTED]`.
2. **Force push** sur `origin/main` (invalide les clones existants).
3. **Coordonner** avec les contributeurs pour re-cloner.
4. **ROTER LES SECRETS R?ELS** dans `deploy.env` sur le serveur (POSTGRES_PASSWORD, JWT_SECRET, ADMIN_INITIAL_PASSWORD, DUCKDNS_TOKEN, GEMINI_API_KEY, ANALYTICS_SALT).

## Fichier de pr?paration
- `scripts/rotate-secrets-git.sh` ? proc?dure et commandes exactes (non ex?cut?)
- `scripts/expressions.txt` ? remplacements pour git-filter-repo

## Statut
? En attente d'autorisation explicite pour le force push et la rotation des secrets sur le serveur.

Aucune ex?cution n'a ?t? lanc?e.
