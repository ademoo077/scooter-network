# scooter-network
=======
# Wilaya d'Alger (16) — Synthèse Environnementale & Contrôle Scooters

Plateforme complète de suivi environnemental, synthèse hebdomadaire (A4/A5, stats croisées, export PDF/CSV/ZIP), cartographie **vue satellite par défaut + plan CARTO/OSM (gratuite, sans clé API)** et **contrôle terrain des scooters inspecteurs de voirie** pour la Cellule Technique de Numérisation de la Wilaya d'Alger (14 Circonscriptions Administratives / 57 Communes).

## Architecture

- **Frontend** : React 19, TypeScript, Vite, Tailwind CSS 4, `lucide-react`, PWA (`manifest.webmanifest` + Service Worker `sw.js` + file d'attente hors-ligne IndexedDB). Interface bilingue **FR / AR** avec bascule RTL.
- **Backend** : Node.js + Express + TypeScript (`server.ts` / `server/app.ts`) avec base SQLite (`better-sqlite3`, mode WAL) et stockage photos sur disque (`sharp` redimensionnement 1600 px + `exifr` métadonnées GPS/date + contrôle magic bytes).
- **Sécurité** :
  - Authentification par cookie `HttpOnly` + JWT signé (`bcryptjs` coût 12, révocation en base via table `sessions`).
  - Protection CSRF (`Origin` / `X-Requested-With`), `helmet`, CORS restreint, limitation de débit (`express-rate-limit`), blocage temporaire après 5 échecs de connexion (15 min), changement de mot de passe obligatoire à la première connexion.
  - Cloisonnement territorial strict côté serveur : chaque requête et chaque accès photo (`/api/photos/:id`) vérifie le périmètre actif du scooter ou de la section (`404` hors périmètre).

## Installation & Démarrage

```bash
npm install
cp .env.example .env
```

Renseignez au minimum `JWT_SECRET` (32+ caractères aléatoires) dans `.env`, puis lancez le serveur :

```bash
# Mode développement (Express + Vite sur port 3000)
npm run dev

# Build production & démarrage
npm run build
npm start
```

## Initialisation des comptes (Premier démarrage)

Deux options sont disponibles sans aucun mot de passe en dur dans le code :

1. **Assistant Web au premier démarrage** : ouvrez `http://localhost:3000` lorsque la base ne contient aucun administrateur. Saisissez l'identifiant et le mot de passe initial de l'administrateur, avec option d'initialisation de l'équipe de démonstration (2 sections, 2 chefs de section et 6 scooters couvrant intégralement les 14 CA / 57 communes). Les mots de passe temporaires générés s'affichent une seule fois.
2. **Script CLI** :

```bash
# Génère l'admin + l'équipe de démo et affiche les mots de passe temporaires une seule fois
npm run seed

# Ou avec mot de passe initial administrateur via variable / argument
ADMIN_INITIAL_PASSWORD="VotreMotDePasseFort16" npm run seed
```

Comptes créés par le seed de démonstration :
- `admin` (`admin`) — Accès complet 14 CA / 57 communes
- `chef.centre`, `chef.est` (`chef_section`) — Validation & supervision de section
- `scooter.centre`, `scooter.ouest`, `scooter.littoral`, `scooter.hussein`, `scooter.harrach`, `scooter.est` (`scooter`) — Inspecteurs terrain couvrant les 57 communes

> Le compte administrateur initial de cet environnement est `admin` / `dexdexdex1` (valeur définie dans `.env` via `ADMIN_INITIAL_PASSWORD`). Le seed CLI avec `--password=...` synchronise aussi le mot de passe d'un compte admin existant.

> Les autres comptes créés par seed ou par l'administrateur ont `must_change_password = 1` et doivent définir un nouveau mot de passe dès leur première connexion.

## Variables d'environnement (`.env.example`)

| Variable | Rôle | Défaut |
| --- | --- | --- |
| `PORT` | Port d'écoute HTTP | `3000` |
| `JWT_SECRET` | Secret de signature des sessions JWT | Aléatoire éphémère si absent (à fixer en prod) |
| `DB_PATH` | Chemin du fichier SQLite | `./data/wilaya.db` |
| `UPLOAD_DIR` | Répertoire des photos traitées | `./data/uploads` |
| `ADMIN_INITIAL_PASSWORD` | Bootstrap automatique admin au démarrage / seed | Vide |
| `APP_URL` | Origine publique autorisée par CORS | Vide |
| `GEMINI_API_KEY` | Optionnel — synthèse narrative IA (`/api/weekly-summary`) ; modèles essayés dans l'ordre : `gemini-3.8-flash`, `gemini-flash-latest`, `gemini-3.1-flash-lite`, `gemini-2.5-flash-lite` | Renseigné dans `.env` |
| Cartes | Vue satellite Esri par défaut, plan CARTO (données OSM), géocodage Nominatim via proxy serveur avec User-Agent — **aucune clé requise** ; les tuiles bénévoles `tile.openstreetmap.org` ne sont pas utilisées | — |

## PWA Mobile & Mode Hors-Ligne (Inspecteurs Scooters)

- Installable sur Android/iOS via le bouton **Installer l'app** ou le menu du navigateur (`public/manifest.webmanifest`).
- Le Service Worker (`public/sw.js`) met en cache l'interface applicative ; la file IndexedDB (`src/utils/offlineQueue.ts`) enregistre les nouveaux signalements et transitions (avec photo APRÈS) hors réseau puis les synchronise automatiquement au retour de la connexion.

## Sauvegarde & Migration des données

- **Sauvegarde ZIP depuis l'interface Admin** : onglet **Administration → Audit, Import & Sauvegarde → Télécharger Sauvegarde ZIP** (inclut un snapshot cohérent de `wilaya.db` et l'ensemble des fichiers `uploads/`).
- **Sauvegarde CLI** :

```bash
npm run backup
# Crée ./backups/wilaya-backup-YYYY-MM-DDTHH-MM-SS.zip
```

- **Migration depuis `localStorage` (`v1`–`v4`)** : depuis **Administration → Audit, Import & Sauvegarde**, utilisez **Importer depuis ce navigateur** ou **Importer un fichier JSON** (`POST /api/admin/import-legacy`).

## Déploiement derrière Reverse Proxy HTTPS (Nginx / Caddy)

- L'application configure `app.set('trust proxy', 1)`. En production HTTPS, assurez-vous que votre reverse proxy transmet les en-têtes `X-Forwarded-Proto: https` et `X-Forwarded-Host` afin que les cookies de session soient émis avec `Secure; SameSite=None; Partitioned` (ou `SameSite=Strict` en HTTP local).
- Activez le stockage persistant sur `./data` (base SQLite + photos uploadées).

## Tests & Vérifications

```bash
# Typage TypeScript
npm run lint

# Build production (client Vite)
npm run build

# Tests unitaires et E2E RBAC/périmètre/cycle complet
npm test

# Tests d'agrégation et référentiel territorial (14 CA / 57 communes)
npx tsx --test src/utils/*.test.ts src/data/*.test.ts
```