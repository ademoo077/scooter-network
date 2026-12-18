# Env Réseaux Scooter — Application Mobile React Native / Expo

Application mobile terrain pour les inspecteurs scooter de la **Wilaya d'Alger (16)**, connectée en temps réel à votre serveur API `Env Réseaux`.

## Fonctionnalités incluses

- **Connexion & serveur configurable** : saisie et test (`/api/health`) de l'adresse du serveur API directement à l'écran de connexion, authentification par jeton sécurisé (`expo-secure-store`) et changement obligatoire de mot de passe temporaire.
- **Navigation terrain à 5 onglets** : `Missions`, `Secteur`, bouton central `+` (`Signaler`), `Carte`, `Profil`.
- **Workflow complet des anomalies** :
  - Création rapide en 2 étapes (8 catégories terrain + catalogue complet domaine / sous-type / EPIC / priorité, origine terrain ou réseaux sociaux).
  - Capture photo AVANT & APRÈS via appareil photo ou galerie avec compression JPEG et lecture GPS EXIF.
  - Qualification des interceptions réseaux sociaux en signalements géolocalisés.
  - Clôture sur place avec phrases rapides, contrôle photo APRÈS / GPS, et historique du dossier.
- **Carte interactive native** (`react-native-maps`) : marqueurs colorés par statut, recherche de rue/quartier (`/api/geo/search`), mode satellite, recentrage GPS, appui long pour créer un point.
- **GPS temps réel & arrière-plan** (`expo-location` + `expo-task-manager`) : position, précision, vitesse, batterie et notifications/diffusions flotte en temps réel via WebSocket (`Authorization: Bearer`) + repli HTTP.
- **Mode hors ligne complet** : cache local (`AsyncStorage`) et file d'attente persistante avec synchronisation automatique dès le retour du réseau.
- **Accessibilité** : bilingue **Français (LTR) / العربية (RTL)**, thème **Jour / Nuit**, et **Mode Soleil / Gros Boutons (XL)**.

## Prérequis locaux

- Node.js 20+
- Application **Expo Go** sur Android/iOS (tests rapides) ou **EAS CLI** pour compiler un **APK Android natif** (recommandé pour le GPS en arrière-plan).

## Lancer en développement

```bash
cd mobile-app
npm install
npx expo start
```

Scannez le QR code affiché avec **Expo Go** (Android) ou l'appareil photo (iOS).

> **Note réseau** : si votre serveur API tourne en local sur votre PC (`http://192.168.x.x:3000`), assurez-vous que le téléphone et le PC sont sur le même Wi-Fi et saisissez `http://192.168.x.x:3000` dans le champ **Adresse du serveur API**.

## Générer un APK Android autonome (EAS Build)

```bash
cd mobile-app
npm install -g eas-cli
eas login
npx eas build -p android --profile preview
```

Le profil `preview` dans `eas.json` produit directement un fichier `.apk` installable sur les téléphones des inspecteurs sans passer par le Play Store.
