import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { VitePWA } from 'vite-plugin-pwa';
import {defineConfig, Plugin} from 'vite';

const CONFIG_DIR = path.dirname(fileURLToPath(import.meta.url));

const VIRTUAL_ARCHIVE_ID = 'virtual:project-archive';
const RESOLVED_VIRTUAL_ARCHIVE_ID = `\0${VIRTUAL_ARCHIVE_ID}`;

const ROOT_ALLOWLIST = [
  '.env.example',
  '.gitignore',
  'index.html',
  'metadata.json',
  'package.json',
  'tsconfig.json',
  'vite.config.ts',
];

const TEXT_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.css',
  '.html',
  '.json',
  '.md',
  '.txt',
  '.svg',
]);

function collectDirectoryFiles(
  rootDir: string,
  subDir: string,
  out: Record<string, string>,
): void {
  const absDir = path.resolve(rootDir, subDir);
  if (!fs.existsSync(absDir)) return;

  const entries = fs.readdirSync(absDir, {withFileTypes: true});
  for (const entry of entries) {
    if (
      entry.name === 'node_modules' ||
      entry.name === 'dist' ||
      entry.name === '.git' ||
      entry.name.startsWith('.env')
    ) {
      continue;
    }

    const relPath = `${subDir}/${entry.name}`;
    const absPath = path.resolve(rootDir, relPath);

    if (entry.isDirectory()) {
      collectDirectoryFiles(rootDir, relPath, out);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (TEXT_EXTENSIONS.has(ext)) {
        out[relPath] = fs.readFileSync(absPath, 'utf-8');
      }
    }
  }
}

function buildArchiveReadme(): string {
  return `# Synthèse Hebdomadaire Environnementale — Wilaya d'Alger (16)

Application React, TypeScript, Vite et Tailwind CSS pour le suivi hebdomadaire des anomalies environnementales par Circonscription Administrative, typologie et EPIC, incluant la feuille A4 imprimable.

## Démarrage rapide

\`\`\`bash
npm install
npm run dev
\`\`\`

L'application démarre sur \`http://localhost:3000\`.

## Scripts disponibles

- \`npm run dev\` : lance le serveur de développement Vite
- \`npm run build\` : génère le bundle de production dans \`dist/\`
- \`npm run preview\` : prévisualise le build de production
- \`npm run lint\` : vérifie le typage TypeScript (\`tsc --noEmit\`)
`;
}

function projectSourceArchivePlugin(rootDir: string): Plugin {
  return {
    name: 'project-source-archive',
    resolveId(id) {
      if (id === VIRTUAL_ARCHIVE_ID) {
        return RESOLVED_VIRTUAL_ARCHIVE_ID;
      }
      return null;
    },
    load(id) {
      if (id !== RESOLVED_VIRTUAL_ARCHIVE_ID) return null;

      const files: Record<string, string> = {};

      for (const fileName of ROOT_ALLOWLIST) {
        const absPath = path.resolve(rootDir, fileName);
        if (fs.existsSync(absPath) && fs.statSync(absPath).isFile()) {
          files[fileName] = fs.readFileSync(absPath, 'utf-8');
        }
      }

      collectDirectoryFiles(rootDir, 'src', files);

      if (!files['README.md']) {
        files['README.md'] = buildArchiveReadme();
      }

      return `export const projectFiles = ${JSON.stringify(files)};`;
    },
  };
}

export default defineConfig(() => {
  const disableHmr =
    process.env.DISABLE_HMR === 'true' ||
    Boolean(process.env.K_SERVICE) ||
    Boolean(process.env.APP_URL?.includes('.run.app'));
  return {
    plugins: [
      ...(disableHmr
        ? [
            {
              name: 'disable-vite-client-ws-when-hmr-off',
              apply: 'serve' as const,
              transform(code: string, id: string) {
                if (id.replace(/\\/g, '/').endsWith('vite/dist/client/client.mjs')) {
                  return code.replace(
                    'transport.connect(createHMRHandler(handleMessage));',
                    '/* HMR WebSocket disabled in preview */'
                  );
                }
                return null;
              },
            },
          ]
        : []),
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        devOptions: {
          enabled: !disableHmr,
          type: 'module',
        },
        includeAssets: [
          'assets/wilaya-logo.png',
          'assets/scooter-badge.jpg',
          'favicon.ico',
          'favicon-16x16.png',
          'favicon-32x32.png',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
          'screenshots/mobile-tournee.png',
          'screenshots/desktop-synthese.png',
          'og-preview.png',
          '.well-known/assetlinks.json',
        ],
        manifest: {
          id: '/',
          name: "Env Réseaux · Wilaya d'Alger (16)",
          short_name: 'Env Réseaux',
          description:
            "Contrôle des anomalies environnementales et suivi terrain des scooters inspecteurs — Wilaya d'Alger (16).",
          theme_color: '#0f766e',
          background_color: '#f6f8fb',
          display: 'standalone',
          display_override: ['window-controls-overlay', 'standalone'],
          orientation: 'portrait-primary',
          scope: '/',
          start_url: '/',
          lang: 'fr',
          dir: 'ltr',
          prefer_related_applications: false,
          launch_handler: {
            client_mode: 'navigate-existing',
          },
          categories: ['productivity', 'utilities'],
          screenshots: [
            {
              src: '/screenshots/mobile-tournee.png',
              sizes: '540x960',
              type: 'image/png',
              form_factor: 'narrow',
              label: 'Application mobile scooter — tournée terrain et carte GPS',
            },
            {
              src: '/screenshots/desktop-synthese.png',
              sizes: '1280x720',
              type: 'image/png',
              form_factor: 'wide',
              label: 'Supervision Wilaya — synthèse et suivi temps réel de la flotte',
            },
          ],
          shortcuts: [
            {
              name: 'Ma tournée',
              short_name: 'Tournée',
              description: 'Voir les anomalies à traiter dans mon périmètre',
              url: '/?tab=todo',
              icons: [
                {
                  src: '/pwa-192x192.png',
                  sizes: '192x192',
                  type: 'image/png',
                },
              ],
            },
            {
              name: 'Signaler un point noir',
              short_name: 'Signaler',
              description: 'Prendre une photo et géolocaliser une anomalie',
              url: '/?action=new-report',
              icons: [
                {
                  src: '/pwa-192x192.png',
                  sizes: '192x192',
                  type: 'image/png',
                },
              ],
            },
            {
              name: 'Carte terrain',
              short_name: 'Carte',
              description: 'Afficher la carte interactive des anomalies',
              url: '/?tab=map',
              icons: [
                {
                  src: '/pwa-192x192.png',
                  sizes: '192x192',
                  type: 'image/png',
                },
              ],
            },
            {
              name: 'Direction Wilaya',
              short_name: 'Direction',
              description: 'Tableau de commandement mobile de la Direction',
              url: '/direction',
              icons: [
                {
                  src: '/pwa-192x192.png',
                  sizes: '192x192',
                  type: 'image/png',
                },
              ],
            },
          ],
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          clientsClaim: true,
          skipWaiting: true,
          cleanupOutdatedCaches: true,
          globPatterns: ['**/*.{js,css,html,ico,png,jpg,jpeg,svg,webmanifest}'],
          globIgnores: ['assets/aistudio/**'],
          maximumFileSizeToCacheInBytes: 12 * 1024 * 1024,
          navigateFallbackDenylist: [
            /^\/api\//,
            /^\/uploads\//,
            /^\/\.well-known\//,
            /^\/robots\.txt$/,
            /^\/sitemap\.xml$/,
          ],
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.(?:googleapis|gstatic)\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 100,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            {
              urlPattern: /\/(?:uploads|assets)\/.+|\/api\/anomalies\/[^/]+\/photo/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'wilaya-photos-cache',
                expiration: {
                  maxEntries: 600,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            {
              urlPattern: /^https:\/\/(?:server\.arcgisonline\.com|tile\.openstreetmap\.org)\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'wilaya-map-tiles-cache-v2',
                expiration: {
                  maxEntries: 2000,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
          ],
        },
      }),
      projectSourceArchivePlugin(CONFIG_DIR),
      // Copies src/assets into dist/ so root-relative asset URLs
      // ("/src/assets/images/...") still resolve in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(CONFIG_DIR, 'dist');
          const srcAssets = path.resolve(CONFIG_DIR, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(CONFIG_DIR, '.'),
      },
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true as const,
      // Optional HMR & file-watching toggle via DISABLE_HMR or Cloud Run preview.
      hmr: !disableHmr,
      ws: disableHmr ? (false as const) : { clientPort: 3000 },
      watch: disableHmr ? null : {},
    },
  };
});
