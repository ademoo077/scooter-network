<div align="center">

<img src="public/assets/wilaya-logo.png" alt="Logo Wilaya d'Alger" width="88" />

# Env Réseaux · Wilaya d'Alger (16)

**Plateforme de suivi environnemental, synthèse hebdomadaire et pilotage temps réel des inspecteurs scooters**

[![License: Apache-2.0](https://img.shields.io/badge/License-Apache--2.0-0f766e.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-22+-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5+-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Docker](https://img.shields.io/badge/Docker-Ready-2496ED?logo=docker&logoColor=white)](docker-compose.yml)

[Fonctionnalités](#-fonctionnalités-principales) · [Aperçu](#-aperçu) · [Installation rapide](#-installation--démarrage-rapide) · [Déploiement Docker & LAN/HTTPS](#-déploiement-docker--hébergement) · [Sécurité](#-sécurité--architecture) · [Tests](#-tests--vérifications)

</div>

---

Plateforme opérationnelle conçue pour la **Cellule Technique de Numérisation de la Wilaya d'Alger (16)** afin de centraliser les signalements environnementaux sur les **14 Circonscriptions Administratives** et **57 Communes**, coordonner les tournées des **inspecteurs scooters**, suivre les **EPIC** et produire les **rapports hebdomadaires officiels**.

---

## 📸 Aperçu

| Supervision Wilaya (Desktop) | Application Terrain Scooter (Mobile PWA) |
| :---: | :---: |
| <img src="public/screenshots/desktop-synthese.png" alt="Supervision Wilaya — Synthèse hebdomadaire" width="540" /> | <img src="public/screenshots/mobile-tournee.png" alt="Application mobile scooter — Tournée et carte GPS" width="240" /> |

---

## ✨ Fonctionnalités principales

### 1. Synthèse hebdomadaire & Reporting officiel
- **Feuille de synthèse imprimable** en formats **A4** et **A5**, export **PDF**, **CSV**, **HTML/JSON** et **archive ZIP**.
- **Synthèse personnalisable** : sélection libre de périodes, plages de dates ou semaines calendaires, filtres par CA, commune, EPIC, typologie, priorité et origine, avec sauvegarde de préréglages.
- **Statistiques croisées** (tableaux matriciels CA × EPIC, Commune × Domaine, etc.) et suivi de performance par **EPIC**.
- **Synthèse narrative IA (optionnelle)** via **Google Gemini** (`POST /api/weekly-summary`) générée strictement côté serveur à partir des indicateurs agrégés.

### 2. Cartographie & Détection des points noirs
- **Vue satellite Esri par défaut** + couche plan **CARTO / OpenStreetMap** (gratuite, sans clé API requise).
- **Carte des points noirs** avec zones de concentration, filtrage dynamique et résolution serveur de liens Google Maps / géocodage Nominatim (`/api/geo`).
- **Veille réseaux sociaux** : suivi des pages locales (Facebook, Instagram, TikTok, etc.) et qualification terrain des signalements interceptés.

### 3. Espace Terrain Inspecteurs Scooters (PWA & Hors-Ligne)
- **PWA installable** sur Android et iOS (`vite-plugin-pwa`, manifeste + icônes + raccourcis).
- **Mode hors-ligne** via file d'attente **IndexedDB** (`src/utils/offlineQueue.ts`) : saisie des anomalies et traitements (avec photos *avant / après*) sans réseau, puis synchronisation automatique au retour de la connexion.
- **Télémétrie temps réel (WebSocket)** : suivi batterie, vitesse, qualité de signal et position GPS des unités scooters depuis l'espace Expert / Supervision.
- **Diffusions flotte** (*broadcasts* ciblés par section ou circonscription) et **classement de performance** des inspecteurs.

### 4. Gouvernance, RBAC & Qualité des données
- **3 rôles cloisonnés côté serveur** :
  - `admin` : accès complet (14 CA / 57 communes), gestion des utilisateurs, sections, affectations, taxonomie dynamique, paramètres globaux, audit et sauvegardes.
  - `chef_section` : supervision de section, validation / rejet des traitements, propositions de réaffectation.
  - `scooter` : tournée ciblée sur son périmètre strict d'affectation (communes / CA).
- **Détection et fusion sans perte des doublons** (`ADMIN` : regroupement géo-temporel et fusion des événements/photos).
- **Interface bilingue Français / Arabe (RTL)** avec bascule instantanée et **mode sombre**.

---

## 🏗 Architecture technique

| Couche | Technologies |
| --- | --- |
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS 4, `lucide-react`, `motion`, Leaflet, `jspdf`, `html-to-image`, `jszip`, `vite-plugin-pwa` |
| **Backend** | Node.js 22, Express 4, TypeScript (`tsx`), WebSockets (`ws`), `zod`, `multer`, `sharp` (redimensionnement 1600 px), `exifr` (EXIF GPS/date) |
| **Base de données** | **PostgreSQL 16** (`pg`, migrations SQL) avec **repli automatique en mémoire** (`server/memoryDb.ts`) si `DATABASE_URL` est absent |
| **IA (optionnelle)** | `@google/genai` côté serveur uniquement (`GEMINI_API_KEY`) |

### Structure du dépôt

```text
├── src/
│   ├── components/         # Vues (Synthèse A4, Carte satellite, Registre, EPIC, Admin, Scooter, Expert...)
│   ├── context/            # AuthContext & TaxonomyContext
│   ├── data/               # Référentiel territorial (14 CA / 57 communes) & taxonomie
│   ├── hooks/              # Télémétrie, dictée vocale, statut réseau, installation PWA
│   └── utils/              # Agrégations, stats croisées, exports PDF/ZIP, file hors-ligne
├── server/
│   ├── routes/             # Routes REST (auth, anomalies, referentiel, taxonomy, admin, telemetry, geo)
│   ├── migrations/         # Schéma PostgreSQL initial
│   ├── __tests__/          # Tests E2E RBAC, périmètre & sécurité (Vitest)
│   ├── app.ts              # Application Express + endpoint Gemini + montage Vite/dist
│   ├── db.ts               # Connexion PostgreSQL + fallback mémoire automatique
│   ├── memoryDb.ts         # Moteur SQL en mémoire compatible pour dev/tests sans Postgres
│   ├── telemetry.ts        # Hub WebSocket télémétrie flotte
│   ├── seed.ts             # CLI d'initialisation des comptes et données de démo
│   └── backup.ts           # CLI d'export ZIP complet (dump + photos)
├── public/                 # Icônes PWA, captures d'écran, assets statiques
├── docker-compose.yml      # Pile Docker standard (frontend + backend + postgres)
├── docker-compose.lan.yml  # Pile Docker réseau local (LAN)
└── docker-compose.prod.yml # Pile Docker production HTTPS (Caddy + DuckDNS)
```

---

## 🚀 Installation & Démarrage rapide

### Prérequis
- **Node.js 22+** et **npm**
- *(Optionnel)* **PostgreSQL 16** — sans `DATABASE_URL`, l'application démarre automatiquement avec une base en mémoire pour le développement et la démonstration.

### 1. Installer et configurer

```bash
npm install
cp .env.example .env
```

Renseignez au minimum `JWT_SECRET` (64+ caractères aléatoires) et, si vous utilisez PostgreSQL, `DATABASE_URL` dans `.env`.

### 2. Lancer le serveur

```bash
# Mode développement (Express + Vite sur le port 3000)
npm run dev

# Build production & démarrage
npm run build
NODE_ENV=production npm start
```

L'application est accessible sur **`http://localhost:3000`**.

---

## 👤 Initialisation des comptes (Premier démarrage)

Aucun mot de passe n'est codé en dur dans le dépôt. Deux méthodes d'initialisation sont disponibles :

1. **Assistant Web au premier lancement** : ouvrez `http://localhost:3000` lorsqu'aucun compte `admin` n'existe encore. Créez le premier administrateur et cochez éventuellement l'initialisation de l'équipe de démonstration (2 sections, 2 chefs de section et 6 scooters couvrant les 14 CA / 57 communes).
2. **Script CLI** :

```bash
# Génère l'administrateur + l'équipe de démo et affiche les mots de passe temporaires une seule fois
npm run seed

# Ou en fixant le mot de passe admin initial
ADMIN_INITIAL_PASSWORD="VotreMotDePasseFort16" npm run seed
```

> Les comptes créés par le seed ou par l'administrateur ont `must_change_password = 1` et doivent définir un nouveau mot de passe dès leur première connexion.

---

## ⚙️ Variables d'environnement

Modèle complet disponible dans [`.env.example`](.env.example) :

| Variable | Rôle | Défaut |
| --- | --- | --- |
| `PORT` | Port d'écoute HTTP du serveur Node.js | `3000` |
| `DATABASE_URL` | Chaîne de connexion PostgreSQL (`postgres://...`) | Base en mémoire si vide |
| `PG_POOL_MAX` | Taille maximale du pool de connexions PostgreSQL | `50` |
| `JWT_SECRET` | Secret de signature des sessions JWT (à fixer en production) | Aléatoire éphémère au démarrage |
| `UPLOAD_DIR` | Répertoire de stockage des photos traitées | `./data/uploads` |
| `LEGACY_UPLOAD_DIR` | Répertoire secondaire optionnel pour anciens médias | Vide |
| `ADMIN_INITIAL_PASSWORD` | Création automatique du compte `admin` au démarrage / seed | Vide |
| `SEED_DEMO_PASSWORD` | Mot de passe temporaire des comptes de démo lors du `seed` | Aléatoire généré |
| `APP_URL` | Origine publique autorisée par CORS (ex. `https://votre-domaine`) | Vide |
| `GEMINI_API_KEY` | Clé API Gemini côté serveur pour `/api/weekly-summary` (optionnel) | Vide |

---

## 🐳 Déploiement Docker & Hébergement

Trois configurations prêtes à l'emploi sont fournies :

| Mode | Fichiers | Guide détaillé |
| --- | --- | --- |
| **Docker standard (local)** | `docker-compose.yml` | `docker compose up -d --build` |
| **Réseau local (LAN / Wi‑Fi)** | `docker-compose.lan.yml`, `deploy-lan.ps1` | [DEPLOY_LAN.md](DEPLOY_LAN.md) |
| **Production HTTPS auto-hébergée** | `docker-compose.prod.yml`, `Caddyfile`, `deploy.ps1`, `deploy.env.example` | [DEPLOY_MODEM.md](DEPLOY_MODEM.md) |

> En production derrière un reverse proxy HTTPS (**Nginx** / **Caddy**), transmettez `X-Forwarded-Proto: https` et `X-Forwarded-Host` (`trust proxy` activé par défaut) et montez un volume persistant sur `./data`.

---

## 🔒 Sécurité & Architecture

- **Authentification & Sessions** : cookies `HttpOnly` + JWT signé, hachage `bcryptjs` (coût 12), révocation en base (`sessions`), rotation / invalidation à la déconnexion et au changement de mot de passe.
- **Durcissement HTTP** : `helmet`, CORS restreint, validation d'origine CSRF (`Origin` / `X-Requested-With`), limitation de débit (`express-rate-limit`), verrouillage temporaire après 5 tentatives échouées (15 min).
- **Cloisonnement territorial strict** : chaque requête API et chaque accès aux médias (`/api/photos/:id`) contrôle le périmètre actif de l'utilisateur (`404` hors périmètre).
- **Traitement sécurisé des photos** : vérification des *magic bytes*, ré-encodage via `sharp`, extraction EXIF GPS/horodatage via `exifr` et limite de taille configurable.

---

## 💾 Sauvegarde & Migration des données

- **Depuis l'interface Admin** : **Administration → Audit, Import & Sauvegarde → Télécharger Sauvegarde ZIP** (snapshot complet des tables + photos `uploads/`).
- **Via CLI** :

```bash
npm run backup
# Génère ./backups/wilaya-backup-YYYY-MM-DDTHH-MM-SS.zip
```

- **Migration depuis `localStorage` (`v1`–`v4`)** : disponible dans **Administration → Audit, Import & Sauvegarde** (`POST /api/admin/import-legacy`).

---

## 🧪 Tests & Vérifications

```bash
# Vérification du typage TypeScript
npm run lint

# Build production du client Vite
npm run build

# Tests serveur E2E : RBAC, périmètre territorial, photos, CSRF & CORS
npm test

# Tests unitaires frontend : agrégations, taxonomie, stats croisées, A4/A5, synthèse
npx tsx --test src/utils/*.test.ts src/data/*.test.ts
```

---

## 📄 Licence

Ce projet est distribué sous licence **Apache 2.0** — voir le fichier [`LICENSE`](LICENSE) pour plus de détails.
