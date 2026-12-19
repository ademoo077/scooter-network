# 12_P2_FINDINGS.md ? Constats P2 (moyenne/faible priorit?)

## SN-RED-007 ? Secrets dans l'historique Git
- **Fichiers** : `deploy.env.example`, `deploy.env`, `.env` (commits 34728cf, 1a5c59d, 9f7365a)
- **Preuve** : `git log --all -p` r?v?le `POSTGRES_PASSWORD=ChangeMeAlnum2026`, `JWT_SECRET=remplacez-par-un-secret-aleatoire-de-64-caracteres`, `ADMIN_INITIAL_PASSWORD=dexdexdex1`, `DUCKDNS_TOKEN=remplacez-par-votre-token-duckdns`
- **Impact** : Si un attaquant clone le d?p?t, il peut retrouver des secrets historiques m?me s'ils sont vid?s dans la version actuelle.
- **Correction** : Rotation des secrets concern?s + r??criture de l'historique Git (`git filter-repo` ou `bfg`) + force push coordonn?. Ne jamais committer de `.env` ni `deploy.env` avec des valeurs r?elles.
- **Statut** : Confirm?
- **S?v?rit?** : ?lev?e

## SN-RED-008 ? Sauvegardes non chiffr?es
- **Fichier** : `server/backup.ts` (fonction `runCliBackup`, ligne ~718)
- **Preuve** : `fs.writeFileSync(outFile, buffer)` ? cr?ation d'un zip sans chiffrement (`crypto` absent du fichier)
- **Impact** : Les sauvegardes contiennent des donn?es personnelles (GPS, photos, hash de mots de passe) en clair sur le disque.
- **Correction** : Ajouter le chiffrement AES-256 des archives de sauvegarde avec une cl? stock?e s?par?ment (variable d'environnement ou secret manager).
- **Statut** : Confirm?
- **S?v?rit?** : Moyenne

## SN-RED-009 ? D?pendances mobiles vuln?rables (Expo)
- **Fichier** : `mobile-app/package.json`
- **Preuve** : `npm audit` d?tecte des vuln?rabilit?s `high`/`moderate` dans `@expo/cli`, `@expo/config`, `@expo/config-plugins` (transitives via expo). Correctif disponible : `expo@58.1.4` (changement de version majeure).
- **Impact** : Risques d'exploitation via les d?pendances Expo (configuration, pr?build, CLI).
- **Correction** : Migrer Expo de 52 ? 58 (major), tester sur un appareil physique, valider les plugins `expo-location`, `expo-image-picker`, `expo-secure-store`.
- **Statut** : Confirm?
- **S?v?rit?** : Moyenne (n?cessite migration majeure, tests approfondis)

## SN-RED-010 ? Verrouillage des d?pendances (bun.lock vs package-lock.json)
- **Fichiers** : `bun.lock`, `package-lock.json`, `mobile-app/package-lock.json`
- **Preuve** : coexistence de deux lockfiles ; `bun.lock` ? la racine alors que les scripts utilisent `npm`.
- **Impact** : Incertitude sur l'arbre de d?pendances r?ellement install? et auditable en production.
- **Correction** : Choisir un gestionnaire unique (npm), supprimer `bun.lock`, s'assurer que `package-lock.json` est ? jour et committ?.
- **Statut** : Confirm?
- **S?v?rit?** : Faible

## Actions d?j? r?alis?es (P0/P1, d?ploy?es)
- Redirection HTTP `:80` ? HTTPS (308)
- CSP appliqu?e (`Content-Security-Policy`)
- `ALLOWED_ORIGINS` d?fini sur le domaine Tailscale
- Routes APK prot?g?es (admin uniquement)
- Tailscale Funnel repoint? vers HTTPS :8443

## Actions P2 n?cessitant autorisation de d?ploiement
1. Rotation des secrets expos?s dans l'historique Git + r??criture de l'historique
2. Ajout du chiffrement aux sauvegardes (`server/backup.ts`)
3. Migration Expo 52 ? 58 (mobile-app)
4. Suppression de `bun.lock`, unification sur `package-lock.json`
5. Ajout de `deploy.env` explicite dans `.gitignore` (d?j? fait localement, ? committer)

Aucun secret n'a ?t? affich? en clair dans ce document.
