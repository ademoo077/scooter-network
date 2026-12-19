<div align="center">

<img src="docs/readme-hero.svg" alt="Env Réseaux · Wilaya d'Alger (16) — Bannière animée" width="100%" />

<br /><br />

[![License](https://img.shields.io/badge/Licence-Apache%202.0-0f766e?style=for-the-badge)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-22+-339933?style=for-the-badge&logo=node.js&logoColor=white)](https://nodejs.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-Strict-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![PWA](https://img.shields.io/badge/PWA-Hors--Ligne-0b3a8f?style=for-the-badge&logo=pwa&logoColor=white)](#3-espace-terrain-inspecteurs-scooters-pwa--hors-ligne)

<br />

**[Aperçu réel](#-aperçu-réel-de-lapplication)** · **[Flux animé](#-flux-opérationnel-en-temps-réel)** · **[Fonctionnalités](#-fonctionnalités-principales)** · **[Démarrage rapide](#-installation--démarrage-rapide)** · **[Docker & LAN/HTTPS](#-déploiement-docker--hébergement)** · **[Sécurité](#-sécurité--contrôle-daccès)**

</div>

---

Plateforme opérationnelle développée pour la **Cellule Technique de Numérisation de la Wilaya d'Alger (16)** afin de piloter le suivi des anomalies environnementales sur les **14 Circonscriptions Administratives** et **57 Communes**, coordonner en temps réel la flotte des **inspecteurs scooters**, suivre la performance des **EPIC** et éditer les **rapports hebdomadaires officiels**.

---

## 📸 Aperçu réel de l'application

<table>
  <thead>
    <tr>
      <th width="68%">🖥️ Supervision Wilaya — Synthèse hebdomadaire &amp; Analyse IA</th>
      <th width="32%">📱 Application Terrain Scooter — PWA Mobile</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td align="center" valign="top">
        <img src="docs/screenshots/desktop-supervision.png" alt="Supervision Wilaya — Synthèse hebdomadaire, KPI et analyse narrative IA" width="100%" />
        <br />
        <sub>
          <b>Pilotage central</b> : sélection rapide par semaine (<code>S50</code>, <code>S49</code>, plage libre), indicateurs temps réel, synthèse narrative IA (réussites &amp; points noirs persistants), exports <b>A4 / A5 / CSV</b>, carte satellite, registre, veille sociale, suivi EPIC et console Expert.
        </sub>
      </td>
      <td align="center" valign="top">
        <img src="docs/screenshots/mobile-scooter.png" alt="Application Mobile Scooter — Organisation terrain et tournée GPS" width="100%" />
        <br />
        <sub>
          <b>Tournée terrain mobile</b> : tableau de bord scooter (<i>Capté réseaux</i>, <i>Signalé</i>, <i>Traité</i>, <i>Historique</i>), prochain point prioritaire avec guidage <b>GPS</b>, clôture par <b>photo APRÈS</b> et filtres par commune.
        </sub>
      </td>
    </tr>
  </tbody>
</table>

---

## ⚡ Flux opérationnel en temps réel

<div align="center">
  <img src="docs/readme-workflow.svg" alt="Flux opérationnel animé : Collecte, Backend RBAC, Terrain PWA, Pilotage Wilaya" width="100%" />
</div>

<details>
<summary><b>Voir le schéma d'architecture interactif (Mermaid)</b></summary>

```mermaid
flowchart LR
  subgraph Client["Frontend React 19 + Vite + Tailwind 4"]
    UI["Supervision Desktop & Rapports A4/A5"]
    PWA["PWA Scooter + File IndexedDB Hors-Ligne"]
    MAP["Carte Satellite Esri + Plan CARTO/OSM"]
  end

  subgraph Server["Backend Node.js · Express + WebSocket"]
    API["API REST + Validation Zod + RBAC"]
    IMG["Sharp 1600px + Exifr EXIF/GPS"]
    WS["Hub Télémétrie Temps Réel (ws)"]
    GEO["Proxy Géocodage Nominatim / Liens Maps"]
    AI["Synthèse Narrative (@google/genai)"]
  end

  subgraph Storage["Persistance"]
    PG[("PostgreSQL 16 (ou MemoryDB fallback)")]
    DISK[("Stockage Photos ./data/uploads")]
  end

  UI & PWA & MAP -->|HTTP / Cookie HttpOnly + JWT| API
  PWA <-->|WebSocket GPS / Batterie / Vitesse| WS
  API --> IMG --> DISK
  API & WS --> PG
  API --> GEO
  API --> AI
```

</details>

---

## ✨ Fonctionnalités principales

### 1. Synthèse hebdomadaire & Reporting officiel
- **Feuille de synthèse imprimable** en formats **A4** et **A5**, avec exports **PDF**, **CSV**, **HTML/JSON** et **archive projet ZIP**.
- **Synthèse personnalisable** : comparaison par semaine calendaire (`S50`, `S49`…) ou plage libre, filtres multicritères (CA, commune, EPIC, typologie, priorité, origine) et sauvegarde de préréglages.
- **Statistiques croisées** (matrices CA × EPIC, Commune × Domaine) et tableau de suivi des performances par **EPIC** (`ASROUT`, `ERMA`, `NETCOM`, etc.).
- **Synthèse narrative IA (optionnelle)** via **Google Gemini** (`POST /api/weekly-summary`), exécutée strictement côté serveur à partir des statistiques agrégées.

### 2. Cartographie satellite & Veille réseaux sociaux
- **Vue satellite Esri par défaut** + couche plan **CARTO / OpenStreetMap** (gratuite, sans clé API).
- **Carte des points noirs** avec zones de densité, filtrage en direct et résolution serveur de liens Google Maps / géocodage Nominatim (`/api/geo`).
- **Module Réseaux Sociaux** : référencement des pages de veille locales et transformation des interceptions en missions terrain pour les scooters.

### 3. Espace Terrain Inspecteurs Scooters (PWA & Hors-Ligne)
- **PWA installable** sur Android et iOS (`vite-plugin-pwa`, manifeste, raccourcis d'accès rapide *Ma tournée*, *Signaler*, *Carte*).
- **File d'attente hors-ligne IndexedDB** (`src/utils/offlineQueue.ts`) : enregistrement des signalements et clôtures (avec photo *AVANT / APRÈS*) sans connexion, puis synchronisation automatique au retour du réseau.
- **Télémétrie flotte en direct (WebSocket)** : batterie, vitesse instantanée/moyenne, état de connexion et position GPS suivis depuis l'espace **Nav Expert**.
- **Diffusions flotte** (*broadcasts* ciblés par section ou circonscription) et **classement des inspecteurs**.

### 4. Gouvernance RBAC, Taxonomie & Qualité
- **3 rôles cloisonnés côté serveur** :
  - `admin` : accès complet aux **14 CA / 57 communes**, gestion des utilisateurs, sections, affectations, taxonomie dynamique, paramètres, diffusions, doublons et sauvegardes.
  - `chef_section` : supervision des équipes de section, validation / rejet des interventions et propositions d'affectation.
  - `scooter` : espace mobile ciblé strictement sur ses communes et circonscriptions assignées.
- **Détection et fusion sans perte des doublons** : regroupement géo-temporel des signalements proches et fusion des historiques et photos.
- **Interface bilingue Français / Arabe (RTL)** avec bascule instantanée et **mode sombre**.

---

## 🗂 Structure du dépôt

<details>
<summary><b>Explorer l'arborescence technique</b></summary>

```text
├── src/
│   ├── components/         # Vues (A4ReportView, SatellitePointsNoirsView, ScooterWorkspace, AdminConsoleView, ExpertWorkspace...)
│   ├── context/            # AuthContext & TaxonomyContext
│   ├── data/               # Référentiel territorial (14 CA / 57 communes) & taxonomie environnementale
│   ├── hooks/              # Télémétrie WebSocket, dictée vocale, statut réseau, installation PWA
│   └── utils/              # Agrégations, stats croisées, exports PDF/ZIP, cache & file hors-ligne
├── server/
│   ├── routes/             # Endpoints REST (auth, anomalies, referentiel, taxonomy, admin, telemetry, geo)
│   ├── migrations/         # Migrations SQL PostgreSQL
│   ├── __tests__/          # Tests E2E RBAC, périmètre territorial, CORS & CSRF (Vitest)
│   ├── app.ts              # Serveur Express, endpoint Gemini et montage Vite / dist
│   ├── db.ts               # Pool PostgreSQL + bascule automatique vers memoryDb
│   ├── memoryDb.ts         # Base SQL en mémoire compatible pour dev/démos sans PostgreSQL
│   ├── telemetry.ts        # Hub WebSocket de télémétrie flotte
│   ├── seed.ts             # Script CLI d'initialisation des comptes et données de démonstration
│   └── backup.ts           # Script CLI d'export ZIP complet
├── public/                 # Icônes PWA et ressources statiques
├── docs/                   # Ressources graphiques, SVG animés et captures d'écran
├── docker-compose.yml      # Pile Docker standard (frontend Nginx + backend + PostgreSQL 16)
├── docker-compose.lan.yml  # Pile Docker réseau local (LAN)
└── docker-compose.prod.yml # Pile Docker production HTTPS (Caddy + Let's Encrypt + DuckDNS)
```

</details>

---

## 🚀 Installation & Démarrage rapide

### Prérequis
- **Node.js 22+** et **npm**
- *(Optionnel)* **PostgreSQL 16** — si `DATABASE_URL` est absent ou indisponible, le serveur bascule automatiquement sur la base en mémoire (`server/memoryDb.ts`).

### 1. Installer les dépendances et configurer l'environnement

```bash
npm install
cp .env.example .env
```

Renseignez au minimum `JWT_SECRET` (64+ caractères aléatoires) et, pour une persistance PostgreSQL, `DATABASE_URL` dans `.env`.

### 2. Lancer l'application

```bash
# Développement (Express + Vite sur le port 3000)
npm run dev

# Build production & démarrage
npm run build
NODE_ENV=production npm start
```

Ouvrez ensuite **`http://localhost:3000`**.

---

## 👤 Initialisation des comptes (Premier démarrage)

Aucun mot de passe n'est codé en dur dans le code source. Deux options sont disponibles :

1. **Assistant Web au premier démarrage** : ouvrez `http://localhost:3000` lorsqu'aucun compte `admin` n'existe encore. Définissez le compte administrateur et cochez si besoin la création de l'équipe de démonstration (2 sections, 2 chefs de section et 6 scooters couvrant les 14 CA / 57 communes).
2. **Script CLI** :

```bash
# Génère l'admin + l'équipe de démo et affiche les mots de passe temporaires une seule fois
npm run seed

# Ou avec un mot de passe administrateur initial explicite
ADMIN_INITIAL_PASSWORD="VotreMotDePasseFort16" npm run seed
```

> Les comptes créés par `seed` ou par l'administrateur ont `must_change_password = 1` et doivent définir un nouveau mot de passe dès leur première connexion.

---

## ⚙️ Variables d'environnement

<details>
<summary><b>Afficher toutes les variables de <code>.env.example</code></b></summary>

| Variable | Rôle | Défaut |
| --- | --- | --- |
| `PORT` | Port d'écoute HTTP du serveur Node.js | `3000` |
| `DATABASE_URL` | Chaîne de connexion PostgreSQL (`postgres://...`) | Base en mémoire si vide |
| `PG_POOL_MAX` | Taille maximale du pool PostgreSQL | `50` |
| `JWT_SECRET` | Secret de signature des sessions JWT (obligatoire en production) | Aléatoire éphémère au démarrage |
| `UPLOAD_DIR` | Répertoire de stockage des photos traitées | `./data/uploads` |
| `LEGACY_UPLOAD_DIR` | Répertoire secondaire optionnel pour anciens médias | Vide |
| `ADMIN_INITIAL_PASSWORD` | Création automatique du compte `admin` au démarrage / seed | Vide |
| `SEED_DEMO_PASSWORD` | Mot de passe temporaire des comptes de démo lors du `seed` | Aléatoire généré |
| `APP_URL` | Origine publique canonique HTTP(S) (ex. `https://votre-domaine`), utilisée pour CORS, `robots.txt`, `sitemap.xml` et Open Graph. Une valeur malformée est ignorée au profit des en-têtes du reverse proxy. | Vide |
| `BACKUP_ENCRYPTION_KEY` | Clé dédiée (64+ caractères) pour le chiffrement AES-256-GCM des sauvegardes (`scripts/backup.sh`) | Repli sur `JWT_SECRET` |
| `GEMINI_API_KEY` | Clé API Gemini côté serveur pour `/api/weekly-summary` (optionnel) | Vide |

</details>

---

## 🐳 Déploiement Docker & Hébergement

| Scénario | Fichiers | Documentation |
| --- | --- | --- |
| **Docker local standard** | `docker-compose.yml` | `docker compose up -d --build` |
| **Réseau local (LAN / Wi‑Fi)** | `docker-compose.lan.yml`, `deploy-lan.ps1` | [DEPLOY_LAN.md](DEPLOY_LAN.md) |
| **Production HTTPS auto-hébergée** | `docker-compose.prod.yml`, `Caddyfile`, `deploy.ps1`, `deploy.env.example` | [DEPLOY_MODEM.md](DEPLOY_MODEM.md) |

> Derrière un reverse proxy HTTPS (**Nginx** / **Caddy**), transmettez `X-Forwarded-Proto: https` et `X-Forwarded-Host` (`trust proxy` activé) et montez un volume persistant sur `./data`.

---

## 🔒 Sécurité & Contrôle d'accès

- **Sessions & Mots de passe** : cookies `HttpOnly` + JWT signé, hachage `bcryptjs` (coût 12), révocation en base (`sessions`) et invalidation lors du changement de mot de passe.
- **Protection HTTP** : `helmet`, CORS restreint, vérification CSRF (`Origin` / `X-Requested-With`), limitation de débit (`express-rate-limit`) et verrouillage temporaire après 5 échecs de connexion (15 min).
- **Cloisonnement territorial strict** : chaque route REST et chaque accès photo (`/api/photos/:id`) vérifie le périmètre effectif de l'utilisateur (`404` hors périmètre).
- **Validation des médias** : contrôle des *magic bytes*, ré-encodage `sharp` (1600 px max) et extraction sécurisée des métadonnées EXIF (`exifr`).

---

## 💾 Sauvegardes & Tests

```bash
# Sauvegarde complète chiffrée AES-256-GCM (tables + photos) dans ./backups/
npm run backup

# Sauvegarde planifiée + empreinte SHA-256 + rétention 30 jours (voir docs/EXPLOITATION.md)
./scripts/backup.sh

# Vérification TypeScript
npm run lint

# Build production Vite
npm run build

# Tests serveur E2E (RBAC, périmètre, photos, CORS & CSRF)
npm test

# Tests unitaires frontend (agrégations, taxonomie, stats croisées, A4/A5, synthèse)
npx tsx --test src/utils/*.test.ts src/data/*.test.ts
```

---

## 📄 Licence

Distribué sous licence **Apache 2.0** — voir [`LICENSE`](LICENSE).

<br />

<div align="center">
  <img src="docs/readme-footer.svg" alt="Wilaya d'Alger (16) — Env Réseaux" width="100%" />
</div>
