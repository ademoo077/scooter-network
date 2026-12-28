import 'dotenv/config';
import { GoogleGenAI, Type } from '@google/genai';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import fs from 'fs';
import helmet from 'helmet';
import http from 'http';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import { createAuthMiddleware, hashPassword, isOriginAllowed, requireRole } from './auth';
import { startCaOverdueDigestScheduler } from './caOverdueDigest';
import { getServerConfig, validateProductionConfig } from './config';
import { openDatabase, type AppDatabase } from './db';
import { createAdminCaRouter } from './routes/adminCaRoutes';
import { createAdminRouter } from './routes/adminRoutes';
import { createAnalyticsRouter } from './routes/analyticsRoutes';
import { createAnomalyRouter } from './routes/anomalyRoutes';
import { createAuthRouter } from './routes/authRoutes';
import { createCaRouter } from './routes/caRoutes';
import { createGeoRouter } from './routes/geoRoutes';
import { createNotificationRouter } from './routes/notificationRoutes';
import { createReferentielRouter } from './routes/referentielRoutes';
import { createTaxonomyRouter } from './routes/taxonomyRoutes';
import { createTelemetryRouter } from './routes/telemetryRoutes';
import { seedDemoDataset } from './seedData';
import { TelemetryHub } from './telemetry';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

interface SummaryBreakdownInput {
  label: string;
  reported: number;
  treated: number;
  untreated: number;
  rate: number;
}

interface WeeklySummaryPayload {
  periodLabel: string;
  total: number;
  treated: number;
  untreated: number;
  rate: number;
  deltaTotal: number | null;
  deltaRatePts: number | null;
  topCirconscriptions: SummaryBreakdownInput[];
  topTypes: SummaryBreakdownInput[];
  topEpics: SummaryBreakdownInput[];
  persistentHotspots: {
    reference: string;
    commune: string;
    circonscription: string;
    domaine: string;
    epic: string;
  }[];
}

function sanitizeText(value: unknown, maxLen = 140): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLen);
}

function sanitizeNumber(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function sanitizeBreakdownList(list: unknown): SummaryBreakdownInput[] {
  if (!Array.isArray(list)) return [];
  return list.slice(0, 12).map((item) => {
    const rec = (item ?? {}) as Record<string, unknown>;
    return {
      label: sanitizeText(rec.label, 80),
      reported: sanitizeNumber(rec.reported),
      treated: sanitizeNumber(rec.treated),
      untreated: sanitizeNumber(rec.untreated),
      rate: sanitizeNumber(rec.rate),
    };
  });
}

function validateSummaryPayload(raw: unknown): WeeklySummaryPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const periodLabel = sanitizeText(obj.periodLabel, 100);
  if (!periodLabel) return null;

  const hotspotsRaw = Array.isArray(obj.persistentHotspots)
    ? obj.persistentHotspots.slice(0, 10)
    : [];

  return {
    periodLabel,
    total: sanitizeNumber(obj.total),
    treated: sanitizeNumber(obj.treated),
    untreated: sanitizeNumber(obj.untreated),
    rate: sanitizeNumber(obj.rate),
    deltaTotal:
      typeof obj.deltaTotal === 'number' && Number.isFinite(obj.deltaTotal)
        ? obj.deltaTotal
        : null,
    deltaRatePts:
      typeof obj.deltaRatePts === 'number' && Number.isFinite(obj.deltaRatePts)
        ? obj.deltaRatePts
        : null,
    topCirconscriptions: sanitizeBreakdownList(obj.topCirconscriptions),
    topTypes: sanitizeBreakdownList(obj.topTypes),
    topEpics: sanitizeBreakdownList(obj.topEpics),
    persistentHotspots: hotspotsRaw.map((h) => {
      const rec = (h ?? {}) as Record<string, unknown>;
      return {
        reference: sanitizeText(rec.reference, 30),
        commune: sanitizeText(rec.commune, 60),
        circonscription: sanitizeText(rec.circonscription, 60),
        domaine: sanitizeText(rec.domaine, 80),
        epic: sanitizeText(rec.epic, 30),
      };
    }),
  };
}

function formatGeminiError(err: unknown): {
  status: number;
  code: string;
  message: string;
} {
  const rawMessage = err instanceof Error ? err.message : String(err);
  if (
    rawMessage.includes('API_KEY_INVALID') ||
    rawMessage.includes('PERMISSION_DENIED') ||
    rawMessage.includes('403')
  ) {
    return {
      status: 403,
      code: 'GEMINI_AUTH_ERROR',
      message:
        'Clé API Gemini invalide ou autorisation refusée. Vérifiez la variable GEMINI_API_KEY dans votre configuration serveur.',
    };
  }
  if (rawMessage.includes('RESOURCE_EXHAUSTED') || rawMessage.includes('429')) {
    return {
      status: 429,
      code: 'GEMINI_QUOTA_EXCEEDED',
      message:
        'Quota Gemini temporairement atteint. Réessayez dans quelques instants.',
    };
  }
  return {
    status: 502,
    code: 'GEMINI_UPSTREAM_ERROR',
    message:
      'Impossible de générer la synthèse IA pour le moment. Veuillez réessayer.',
  };
}

async function ensureEnvAdminIfConfigured(
  db: AppDatabase,
  uploadDir: string
): Promise<void> {
  const cfg = getServerConfig();
  if (!cfg.adminInitialPassword) return;
  const existingAdmin = await db.get<{ id: number }>(
    "SELECT id FROM users WHERE role = 'admin' LIMIT 1"
  );
  if (existingAdmin) return;

  const hash = await hashPassword(cfg.adminInitialPassword);
  const inserted = await db.get<{ id: number }>(
    `INSERT INTO users (username, full_name, role, section_id, phone, password_hash, must_change_password, active)
     VALUES ($1, $2, 'admin', NULL, $3, $4, 1, 1)
     RETURNING id`,
    ['admin', 'Administrateur Wilaya', '021 00 00 16', hash]
  );

  if (process.env.NODE_ENV !== 'production') {
    const adminId = inserted!.id;
    await seedDemoDataset(db, uploadDir, {
      assignedByAdminId: adminId,
      includeBaselineAnomalies: true,
    });
  }
}

const SAFE_HOST_RE =
  /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*|\[[0-9a-f:.]+\])(?::\d{1,5})?$/;

/** Host from X-Forwarded-Host / Host, or '' when it is not a plain hostname[:port]. */
export function readRequestHost(req: Request): string {
  const rawHost = req.headers['x-forwarded-host'] || req.headers.host || '';
  const host = (Array.isArray(rawHost) ? rawHost[0] : rawHost)
    .split(',')[0]
    .trim()
    .toLowerCase();
  return host.length <= 255 && SAFE_HOST_RE.test(host) ? host : '';
}

function readRequestProto(req: Request): string {
  const fwdProto = req.headers['x-forwarded-proto'];
  const proto = (Array.isArray(fwdProto) ? fwdProto[0] : fwdProto || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  return proto === 'http' || proto === 'https' ? proto : '';
}

export function resolvePublicOrigin(req: Request): string {
  const liveAppUrl = getServerConfig().appUrl;
  if (liveAppUrl) return liveAppUrl.replace(/\/+$/, '');
  const proto = readRequestProto(req) || (req.secure ? 'https' : 'http');
  return `${proto}://${readRequestHost(req) || 'localhost:3000'}`;
}

export interface CreateAppOptions {
  databaseUrl?: string;
  uploadDir?: string;
  disableRateLimit?: boolean;
}

export async function createApp(options: CreateAppOptions = {}) {
  const databaseUrl =
    options.databaseUrl !== undefined
      ? options.databaseUrl
      : process.env.DATABASE_URL?.trim();
  validateProductionConfig(databaseUrl);

  const cfg = getServerConfig();
  const uploadDir = options.uploadDir || cfg.uploadDir;
  const db = await openDatabase(databaseUrl);

  await ensureEnvAdminIfConfigured(db, uploadDir);
  const telemetryHub = new TelemetryHub(db);
  await telemetryHub.init();

  const app = express();
  app.set('trust proxy', 1);
  app.use(compression({ threshold: 1024 }));

  app.use((req, res, next) => {
    const liveForceHttps = getServerConfig().forceHttps;
    const shouldForceHttps =
      liveForceHttps === true ||
      (liveForceHttps !== false && process.env.NODE_ENV === 'production');
    const isSafeDocumentGet =
      (req.method === 'GET' || req.method === 'HEAD') &&
      !req.path.startsWith('/api/');
    if (shouldForceHttps && isSafeDocumentGet) {
      const proto = readRequestProto(req);
      const host = readRequestHost(req);
      const hostname = host.split(':')[0];
      const isLocal =
        hostname === 'localhost' ||
        hostname === '127.0.0.1' ||
        hostname.startsWith('192.168.') ||
        hostname.startsWith('10.');
      if (proto === 'http' && host && !isLocal) {
        const appUrl = getServerConfig().appUrl;
        let target = `https://${host}`;
        if (appUrl) {
          try {
            target = `https://${new URL(appUrl).host}`;
          } catch {
            /* keep request host */
          }
        }
        res.redirect(301, `${target}${req.originalUrl}`);
        return;
      }
    }
    next();
  });

  const isProd = process.env.NODE_ENV === 'production';
  app.use(
    helmet({
      xFrameOptions: false,
      crossOriginEmbedderPolicy: false,
      crossOriginOpenerPolicy: false,
      crossOriginResourcePolicy: false,
      contentSecurityPolicy: isProd
        ? {
            directives: {
              defaultSrc: ["'self'"],
              scriptSrc: ["'self'"],
              scriptSrcAttr: ["'unsafe-inline'"],
              styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
              fontSrc: ["'self'", 'data:', 'https://fonts.gstatic.com'],
              imgSrc: [
                "'self'",
                'data:',
                'blob:',
                'https://server.arcgisonline.com',
                'https://*.basemaps.cartocdn.com',
                'https://tile.openstreetmap.org',
                'https://*.tile.openstreetmap.org',
                'https://maps.googleapis.com',
                'https://maps.gstatic.com',
              ],
              connectSrc: [
                "'self'",
                'ws:',
                'wss:',
                'https://nominatim.openstreetmap.org',
                'https://server.arcgisonline.com',
                'https://*.basemaps.cartocdn.com',
                'https://tile.openstreetmap.org',
                'https://*.tile.openstreetmap.org',
                'https://maps.googleapis.com',
              ],
              workerSrc: ["'self'", 'blob:'],
              manifestSrc: ["'self'"],
              objectSrc: ["'none'"],
              baseUri: ["'self'"],
              formAction: ["'self'"],
              frameAncestors: ["'self'"],
            },
          }
        : false,
    })
  );
  app.use((_req, res, next) => {
    res.setHeader('Permissions-Policy', 'geolocation=(self), camera=(self)');
    next();
  });

  app.use(
    cors((req, callback) => {
      const origin = req.headers.origin;
      if (!origin) {
        callback(null, { origin: true, credentials: true });
        return;
      }
      const allowed = isOriginAllowed(origin, req.headers, {
        allowDevPatterns: true,
      });
      callback(null, { origin: allowed, credentials: true });
    })
  );

  app.use(cookieParser());
  app.use(express.json({ limit: '6mb' }));

  const geoLimiter = !options.disableRateLimit
    ? rateLimit({
        windowMs: 60 * 1000,
        max: 60,
        standardHeaders: true,
        legacyHeaders: false,
        message: {
          code: 'RATE_LIMITED',
          error: 'Trop de requêtes de géolocalisation. Réessayez dans un instant.',
        },
      })
    : (_req: Request, _res: Response, next: NextFunction) => next();

  const weeklySummaryLimiter = !options.disableRateLimit
    ? rateLimit({
        windowMs: 15 * 60 * 1000,
        max: 30,
        standardHeaders: true,
        legacyHeaders: false,
        message: {
          code: 'RATE_LIMITED',
          error: 'Trop de générations de synthèse IA. Réessayez plus tard.',
        },
      })
    : (_req: Request, _res: Response, next: NextFunction) => next();

  const photoUploadLimiter = !options.disableRateLimit
    ? rateLimit({
        windowMs: 60 * 1000,
        max: 40,
        standardHeaders: true,
        legacyHeaders: false,
        message: {
          code: 'RATE_LIMITED',
          error: 'Trop de téléversements de photos. Réessayez dans un instant.',
        },
      })
    : (_req: Request, _res: Response, next: NextFunction) => next();

  const restoreLimiter = !options.disableRateLimit
    ? rateLimit({
        windowMs: 15 * 60 * 1000,
        max: 5,
        standardHeaders: true,
        legacyHeaders: false,
        message: {
          code: 'RATE_LIMITED',
          error: 'Trop de tentatives de restauration. Réessayez plus tard.',
        },
      })
    : (_req: Request, _res: Response, next: NextFunction) => next();

  if (!options.disableRateLimit) {
    app.use(
      '/api',
      rateLimit({
        windowMs: 60 * 1000,
        max: 600,
        skip: (req) => req.path === '/health',
        standardHeaders: true,
        legacyHeaders: false,
        message: {
          code: 'RATE_LIMITED',
          error: 'Trop de requêtes API. Veuillez patienter.',
        },
      })
    );
  }

  app.get('/api/health', async (_req, res) => {
    try {
      await db.get('SELECT 1 AS ok');
      res.json({
        ok: true,
        db: db.pool ? 'postgresql' : 'memory',
        service: 'wilaya-alger-voirie',
      });
    } catch {
      res.status(503).json({
        ok: false,
        error: 'Service temporairement indisponible.',
      });
    }
  });

  app.use('/api/auth', createAuthRouter(db));
  app.use('/api', createAnalyticsRouter(db));
  app.use('/api', createReferentielRouter(db));
  app.post('/api/anomalies/:id/photos', photoUploadLimiter);
  app.use('/api', createAnomalyRouter(db, telemetryHub));
  app.post('/api/admin/restore', restoreLimiter);
  app.use('/api', createAdminRouter(db, telemetryHub));
  app.use('/api/admin', createTaxonomyRouter(db));
  app.use('/api', createTelemetryRouter(db, telemetryHub));
  app.use('/api', createNotificationRouter(db, telemetryHub));
  app.post('/api/ca/synthesis-summary', weeklySummaryLimiter);
  app.use('/api/ca', createCaRouter(db));
  app.use('/api/admin/ca', createAdminCaRouter(db, telemetryHub));

  app.get('/robots.txt', (req, res) => {
    const origin = resolvePublicOrigin(req);
    res.type('text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(
      [
        'User-agent: *',
        'Allow: /',
        'Allow: /confidentialite',
        'Allow: /conditions',
        'Disallow: /api/',
        'Disallow: /uploads/',
        `Sitemap: ${origin}/sitemap.xml`,
      ].join('\n') + '\n'
    );
  });

  app.get('/sitemap.xml', (req, res) => {
    const origin = resolvePublicOrigin(req);
    const today = new Date().toISOString().slice(0, 10);
    const urls = [
      { loc: `${origin}/`, changefreq: 'weekly', priority: '1.0' },
      { loc: `${origin}/confidentialite`, changefreq: 'monthly', priority: '0.5' },
      { loc: `${origin}/conditions`, changefreq: 'monthly', priority: '0.5' },
    ];
    const xml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      ...urls.map(
        (u) =>
          `  <url>\n    <loc>${u.loc}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`
      ),
      '</urlset>',
    ].join('\n');
    res.type('application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(xml);
  });

  const requireAuth = createAuthMiddleware(db);
  // Geocoding is proxied server-side so Nominatim receives a valid User-Agent.
  app.use('/api/geo', geoLimiter, requireAuth, createGeoRouter());
  app.post(
    '/api/weekly-summary',
    weeklySummaryLimiter,
    requireAuth,
    requireRole('admin', 'chef_section', 'scooter', 'responsable_general'),
    async (req, res) => {
    const payload = validateSummaryPayload(req.body);
    if (!payload) {
      res.status(400).json({
        code: 'INVALID_PAYLOAD',
        error: 'Données statistiques invalides pour la synthèse.',
      });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      res.status(503).json({
        code: 'API_KEY_MISSING',
        error:
          'Aucune clé API Gemini détectée côté serveur. Configurez GEMINI_API_KEY dans votre environnement serveur.',
      });
      return;
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'env-reseaux-wilaya16/1.0',
          },
        },
      });

      const prompt = [
        `Analyse les statistiques environnementales de la Wilaya d'Alger (16) pour la période : ${payload.periodLabel}.`,
        `Indicateurs globaux : ${payload.total} signalements, ${payload.treated} traités (${payload.rate.toFixed(1)}%), ${payload.untreated} non traités.`,
        payload.deltaTotal !== null
          ? `Évolution volume vs période précédente : ${payload.deltaTotal >= 0 ? '+' : ''}${payload.deltaTotal}.`
          : '',
        payload.deltaRatePts !== null
          ? `Évolution du taux de traitement : ${payload.deltaRatePts >= 0 ? '+' : ''}${payload.deltaRatePts.toFixed(1)} pts.`
          : '',
        `Par Circonscription (Daïra) : ${JSON.stringify(payload.topCirconscriptions)}`,
        `Par Typologie : ${JSON.stringify(payload.topTypes)}`,
        `Par EPIC : ${JSON.stringify(payload.topEpics)}`,
        `Exemples de points noirs non traités : ${JSON.stringify(payload.persistentHotspots)}`,
      ]
        .filter(Boolean)
        .join('\n');

      const generationConfig = {
        contents: prompt,
        config: {
          systemInstruction:
            "Tu es l'analyste technique de la Cellule Technique de Numérisation de la Wilaya d'Alger (16). Rédige une synthèse opérationnelle concise, factuelle et en français administratif clair, en t'appuyant strictement sur les chiffres fournis. Mets en évidence les réussites concrètes (meilleurs taux / EPIC / Daïras) et les points noirs persistants (stocks non traités, domaines critiques). Sois direct et chiffré.",
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              headline: {
                type: Type.STRING,
                description:
                  'Titre synthétique de 10 à 16 mots résumant la tendance de la période.',
              },
              overview: {
                type: Type.STRING,
                description:
                  'Paragraphe de 2 à 3 phrases résumant le volume, le taux de résolution et les dynamiques territoriales.',
              },
              achievements: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description:
                  '2 à 3 points forts chiffrés (réussites EPIC, Daïras ou domaines maîtrisés).',
              },
              persistentHotspots: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description:
                  '2 à 3 points noirs persistants nécessitant une intervention prioritaire.',
              },
              recommendation: {
                type: Type.STRING,
                description:
                  '1 recommandation opérationnelle immédiate pour la semaine suivante.',
              },
            },
            required: [
              'headline',
              'overview',
              'achievements',
              'persistentHotspots',
              'recommendation',
            ],
          },
        },
      };

      // Some models are retired or temporarily overloaded; try the next one automatically.
      const candidateModels = [
        'gemini-3.8-flash',
        'gemini-flash-latest',
        'gemini-3.1-flash-lite',
        'gemini-2.5-flash-lite',
      ];
      let rawText = '';
      let lastGenerationError: unknown = null;
      for (const model of candidateModels) {
        try {
          const response = await ai.models.generateContent({
            model,
            ...generationConfig,
          });
          const text = (response.text ?? '').trim();
          if (text) {
            rawText = text;
            break;
          }
          lastGenerationError = new Error('Empty model response');
        } catch (err) {
          lastGenerationError = err;
          const message = err instanceof Error ? err.message : String(err);
          const status = (err as { status?: number })?.status;
          const retryable =
            status === 429 ||
            status === 503 ||
            status === 404 ||
            /UNAVAILABLE|NOT_FOUND|404|503|429|RESOURCE_EXHAUSTED|quota|rate limit|too many requests|high demand|no longer available/i.test(
              message
            );
          if (!retryable) {
            throw err;
          }
        }
      }
      if (!rawText) {
        throw lastGenerationError ?? new Error('Empty model response');
      }

      const parsed = JSON.parse(rawText) as Record<string, unknown>;
      res.json({
        headline: sanitizeText(parsed.headline, 240),
        overview: sanitizeText(parsed.overview, 900),
        achievements: Array.isArray(parsed.achievements)
          ? parsed.achievements.slice(0, 4).map((x) => sanitizeText(x, 260))
          : [],
        persistentHotspots: Array.isArray(parsed.persistentHotspots)
          ? parsed.persistentHotspots
              .slice(0, 4)
              .map((x) => sanitizeText(x, 260))
          : [],
        recommendation: sanitizeText(parsed.recommendation, 320),
        generatedAt: new Date().toISOString(),
      });
    } catch (err) {
      console.error('[gemini] generation failed:', err);
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({
        code: formatted.code,
        error: formatted.message,
      });
    }
  });

  app.get('/.well-known/assetlinks.json', (_req, res) => {
    const prodFile = path.resolve(ROOT_DIR, 'dist', '.well-known', 'assetlinks.json');
    const pubFile = path.resolve(ROOT_DIR, 'public', '.well-known', 'assetlinks.json');
    const targetFile = fs.existsSync(prodFile) ? prodFile : pubFile;
    if (fs.existsSync(targetFile)) {
      res.setHeader('Cache-Control', 'no-cache');
      res.type('application/json');
      res.sendFile(targetFile);
      return;
    }
    res.status(404).json({ code: 'NOT_FOUND', error: 'assetlinks.json introuvable.' });
  });

  app.all('/api/*', (_req, res) => {
    res.status(404).json({ code: 'NOT_FOUND', error: 'Endpoint introuvable.' });
  });

  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    if (res.headersSent) return;
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        const isRestore = req.path.includes('/admin/restore');
        res.status(413).json({
          code: isRestore ? 'BACKUP_TOO_LARGE' : 'PHOTO_TOO_LARGE',
          error: isRestore
            ? 'Archive ZIP trop volumineuse (max 100 Mo).'
            : 'Fichier photo trop volumineux (max 12 Mo).',
        });
        return;
      }
      res.status(400).json({
        code: 'UPLOAD_ERROR',
        error: 'Erreur lors du téléversement du fichier.',
      });
      return;
    }

    const bodyErr = err as { type?: string; status?: number };
    if (bodyErr?.type === 'entity.too.large' || bodyErr?.status === 413) {
      res.status(413).json({
        code: 'PAYLOAD_TOO_LARGE',
        error: 'Données envoyées trop volumineuses.',
      });
      return;
    }
    if (err instanceof SyntaxError && bodyErr?.status === 400) {
      res.status(400).json({
        code: 'INVALID_JSON',
        error: 'Format de requête JSON invalide.',
      });
      return;
    }

    console.error('[server error]', err);
    res.status(500).json({
      code: 'INTERNAL_ERROR',
      error: 'Erreur interne du serveur.',
    });
  });

  return { app, db, telemetryHub };
}

export async function startServer() {
  const { app, db, telemetryHub } = await createApp();
  const port = getServerConfig().port;
  const httpServer = http.createServer(app);
  httpServer.keepAliveTimeout = 65_000;
  httpServer.headersTimeout = 66_000;
  httpServer.requestTimeout = 60_000;
  telemetryHub.attachWebSocketServer(httpServer);
  const stopCaOverdueDigest = startCaOverdueDigestScheduler(db, telemetryHub);

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const disableHmr =
      process.env.DISABLE_HMR === 'true' ||
      Boolean(process.env.K_SERVICE) ||
      Boolean(process.env.APP_URL?.includes('.run.app'));
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: !disableHmr,
        ws: disableHmr ? (false as const) : { server: httpServer, clientPort: port },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(ROOT_DIR, 'dist');
    const indexHtmlPath = path.join(distPath, 'index.html');
    const cachedIndexHtml = fs.existsSync(indexHtmlPath)
      ? fs.readFileSync(indexHtmlPath, 'utf-8')
      : null;

    app.use(
      express.static(distPath, {
        index: false,
        dotfiles: 'allow',
        setHeaders: (res, filePath) => {
          const base = path.basename(filePath);
          if (
            base === 'index.html' ||
            base === 'sw.js' ||
            base === 'manifest.webmanifest' ||
            base === 'assetlinks.json'
          ) {
            res.setHeader('Cache-Control', 'no-cache');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (/\.(?:png|jpe?g|svg|webp|ico)$/i.test(base)) {
            res.setHeader('Cache-Control', 'public, max-age=86400');
          }
        },
      })
    );
    app.get('*', (req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      if (cachedIndexHtml) {
        const origin = resolvePublicOrigin(req);
        const absoluteOgImage = `${origin}/og-preview.png`;
        const html = cachedIndexHtml
          .replace(/content="\/og-preview\.png"/g, `content="${absoluteOgImage}"`)
          .replace(/"image": "\/og-preview\.png"/g, `"image": "${absoluteOgImage}"`);
        res.type('text/html; charset=utf-8').send(html);
        return;
      }
      res.sendFile(indexHtmlPath);
    });
  }

  const shutdown = () => {
    stopCaOverdueDigest();
    telemetryHub.close();
    httpServer.close(() => {
      void db.close().finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${port}`);
  });

  return { app, db, telemetryHub, httpServer };
}
