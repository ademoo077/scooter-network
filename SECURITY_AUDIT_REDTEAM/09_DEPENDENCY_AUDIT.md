# 09_DEPENDENCY_AUDIT.md

## Backend (package.json)
D?pendances notables :
- `express` 4.21.2
- `jsonwebtoken` 9.0.3
- `bcryptjs` 3.0.3
- `multer` 2.5.0
- `sharp` 0.35.6
- `zod` 4.6.7
- `express-rate-limit` 8.7.5
- `helmet` 8.3.0
- `cors` 2.8.6
- `cookie-parser` 1.4.7
- `ws` 8.23.1
- `pg` 8.16.0
- `@google/genai` 2.4.0

## Mobile (mobile-app/package.json)
- `expo` ~52.0.38
- `react-native` 0.76.7
- `expo-secure-store` ~14.0.1
- `expo-location` ~18.0.7
- `expo-image-picker` ~16.0.6
- `react-native-maps` 1.18.0

## Constats
- `bun.lock` pr?sent ? la racine mais `package.json` utilise `npm` (scripts `npm test`, `npm run build`). Conflit potentiel entre lockfiles.
- `package-lock.json` g?n?r? (593 packages pr?c?demment).
- Aucune analyse CVE (`npm audit`, `trivy`, `gitleaks`) n'a ?t? ex?cut?e pendant cette phase de lecture seule.

## Actions requises
1. Confirmer le gestionnaire de d?pendances de r?f?rence (npm vs bun).
2. Ex?cuter `npm audit --omit=dev` en environnement de staging.
3. V?rifier les advisories officiels pour chaque d?pendance.
4. Mettre ? jour le lockfile de mani?re reproductible.
5. Recommander Dependabot ou ?quivalent.

Aucune mise ? jour majeure n'a ?t? effectu?e sans plan de migration.
