import { GoogleGenAI } from '@google/genai';
import { Router } from 'express';
import { z } from 'zod';
import {
  AuthenticatedRequest,
  createAuthMiddleware,
  requireRole,
} from '../auth';
import {
  filterRowsForUserRole,
  hasCaPermission,
  isSingleAnomalyVisibleToCa,
  isValidCirconscriptionId,
} from '../caScope';
import { asyncHandler, type QueryableDb } from '../db';
import { CIRCONSCRIPTIONS } from '../referentiel';

const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

const caSynthesisRequestSchema = z.object({
  periodKey: z.string().trim().min(1).max(64).default('all'),
  week: z.string().trim().max(24).optional(),
  dateFrom: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  dateTo: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  lang: z.enum(['fr', 'ar']).default('fr'),
  force: z.boolean().optional().default(false),
});

interface AnomalySummaryRow {
  id: string;
  reference: string;
  week: string;
  circonscription: string;
  commune: string;
  type: string;
  domaine_ar?: string | null;
  priority?: string | null;
  epic: string;
  status: string;
  reported_at?: string | null;
  location?: string | null;
  report_nature?: string | null;
  photo_before?: string | null;
  photo_before_legacy?: string | null;
  lat?: number | null;
  lng?: number | null;
  deleted_at?: Date | string | null;
}

export interface CaAiSummaryPayload {
  headline: string;
  overview: string;
  achievements: string[];
  persistentHotspots: string[];
  recommendation: string;
  generatedAt: string;
  cached: boolean;
  periodKey: string;
  lang: 'fr' | 'ar';
  statsSnapshot: {
    total: number;
    treated: number;
    inProgress: number;
    untreated: number;
    rate: number;
  };
}

function sanitizeText(value: unknown, maxLen = 280): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLen);
}

function parseDateToIso(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const s = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const fr = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s);
  if (fr) {
    const [, dd, mm, yyyy] = fr;
    return `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
  }
  return null;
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
        'Clé API Gemini invalide ou autorisation refusée. Vérifiez la configuration serveur.',
    };
  }
  if (rawMessage.includes('RESOURCE_EXHAUSTED') || rawMessage.includes('429')) {
    return {
      status: 429,
      code: 'GEMINI_QUOTA_EXCEEDED',
      message:
        'Quota IA temporairement atteint. Réessayez dans quelques instants.',
    };
  }
  return {
    status: 502,
    code: 'GEMINI_UPSTREAM_ERROR',
    message:
      'Impossible de générer la synthèse IA pour le moment. Veuillez réessayer.',
  };
}

export function createCaRouter(db: QueryableDb): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.post(
    '/synthesis-summary',
    requireAuth,
    requireRole('responsable_ca'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const user = req.authUser!;
      const scope = req.authScope!;

      if (
        !user.circonscriptionId ||
        !isValidCirconscriptionId(user.circonscriptionId)
      ) {
        res.status(403).json({
          code: 'CA_SCOPE_MISSING',
          error: 'Aucune Circonscription Administrative associée à ce compte.',
        });
        return;
      }

      if (!(await hasCaPermission(db, user, 'canAiSynthesis'))) {
        res.status(403).json({
          code: 'FEATURE_DISABLED',
          error:
            'La synthèse IA est désactivée pour cette Circonscription Administrative.',
        });
        return;
      }

      const parsed = caSynthesisRequestSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({
          code: 'INVALID_PAYLOAD',
          error: 'Paramètres de période invalides pour la synthèse CA.',
        });
        return;
      }

      const { week, dateFrom, dateTo, lang, force } = parsed.data;
      const caDef = CIRCONSCRIPTIONS.find(
        (c) => c.id === user.circonscriptionId
      );
      if (!caDef) {
        res.status(403).json({
          code: 'CA_SCOPE_MISSING',
          error: 'Circonscription Administrative introuvable.',
        });
        return;
      }

      // Compute canonical cache key strictly from validated period parameters
      let canonicalPeriodKey = 'all';
      if (dateFrom || dateTo) {
        canonicalPeriodKey = `range:${dateFrom || 'min'}_${dateTo || 'max'}`;
      } else if (week && week !== 'ALL') {
        canonicalPeriodKey = `week:${week}`;
      } else if (parsed.data.periodKey !== 'all') {
        canonicalPeriodKey = parsed.data.periodKey
          .replace(/[^a-zA-Z0-9_:-]/g, '')
          .slice(0, 64) || 'all';
      }
      const dbCacheKey = `${canonicalPeriodKey}:${lang}`;

      // 1. Check server-side cache scoped strictly to (circonscription_id, period_key)
      if (!force) {
        const cachedRow = await db.get<{
          summary_json: string;
          generated_at: Date | string;
        }>(
          `SELECT summary_json, generated_at
           FROM ca_ai_summary_cache
           WHERE circonscription_id = $1 AND period_key = $2`,
          [user.circonscriptionId, dbCacheKey]
        );
        if (cachedRow) {
          const ts = new Date(cachedRow.generated_at).getTime();
          if (Number.isFinite(ts) && Date.now() - ts < CACHE_TTL_MS) {
            try {
              const cachedObj = JSON.parse(
                cachedRow.summary_json
              ) as Omit<CaAiSummaryPayload, 'cached'>;
              res.json({
                ...cachedObj,
                cached: true,
                periodKey: canonicalPeriodKey,
                lang,
              });
              return;
            } catch {
              // ignore malformed cached JSON and regenerate
            }
          }
        }
      }

      // 2. Compute strictly server-side CA stats (ZERO interceptions, ZERO client-injected numbers)
      const rawRows = await db.all<AnomalySummaryRow>(
        `SELECT * FROM anomalies WHERE circonscription = $1 AND deleted_at IS NULL`,
        [user.circonscriptionId]
      );
      const visibleRows = await filterRowsForUserRole(db, user, scope, rawRows);

      const periodRows = visibleRows.filter((row) => {
        if (dateFrom || dateTo) {
          const iso = parseDateToIso(row.reported_at);
          if (!iso) return false;
          if (dateFrom && iso < dateFrom) return false;
          if (dateTo && iso > dateTo) return false;
          return true;
        }
        if (week && week !== 'ALL') {
          return row.week === week;
        }
        return true;
      });

      const total = periodRows.length;
      const treated = periodRows.filter((r) => r.status === 'treated').length;
      const inProgress = periodRows.filter(
        (r) => r.status === 'in_progress'
      ).length;
      const untreated = periodRows.filter((r) => r.status === 'untreated').length;
      const rate = total > 0 ? Math.round((treated / total) * 1000) / 10 : 0;

      const byCommune = caDef.communes.map((commune) => {
        const subset = periodRows.filter((r) => r.commune === commune);
        const cTotal = subset.length;
        const cTreated = subset.filter((r) => r.status === 'treated').length;
        const cUntreated = subset.filter((r) => r.status === 'untreated').length;
        return {
          commune,
          total: cTotal,
          treated: cTreated,
          untreated: cUntreated,
          rate: cTotal > 0 ? Math.round((cTreated / cTotal) * 100) : 0,
        };
      });

      const epicMap = new Map<
        string,
        { epic: string; total: number; treated: number; untreated: number }
      >();
      const typeMap = new Map<
        string,
        { type: string; total: number; treated: number; untreated: number }
      >();
      for (const r of periodRows) {
        const ep = epicMap.get(r.epic) ?? {
          epic: r.epic,
          total: 0,
          treated: 0,
          untreated: 0,
        };
        ep.total += 1;
        if (r.status === 'treated') ep.treated += 1;
        if (r.status === 'untreated') ep.untreated += 1;
        epicMap.set(r.epic, ep);

        const tyKey = (lang === 'ar' && r.domaine_ar) ? r.domaine_ar : r.type;
        const ty = typeMap.get(tyKey) ?? {
          type: tyKey,
          total: 0,
          treated: 0,
          untreated: 0,
        };
        ty.total += 1;
        if (r.status === 'treated') ty.treated += 1;
        if (r.status === 'untreated') ty.untreated += 1;
        typeMap.set(tyKey, ty);
      }

      const apiKey = process.env.GEMINI_API_KEY?.trim();
      if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
        res.status(503).json({
          code: 'API_KEY_MISSING',
          error:
            lang === 'ar'
              ? 'مفتاح خدمة الذكاء الاصطناعي غير مضبوط على الخادم.'
              : 'Aucune clé API Gemini configurée côté serveur. Les tableaux statistiques restent disponibles.',
        });
        return;
      }

      const hotspots = periodRows
        .filter((r) => r.status === 'untreated')
        .sort((a, b) => {
          const score = (p?: string | null) =>
            p === 'critique' ? 3 : p === 'haute' ? 2 : 1;
          return score(b.priority) - score(a.priority);
        })
        .slice(0, 6)
        .map((r) => ({
          reference: sanitizeText(r.reference, 32),
          commune: sanitizeText(r.commune, 60),
          epic: sanitizeText(r.epic, 32),
          priority: sanitizeText(r.priority || 'normale', 20),
          location: sanitizeText(r.location || '', 100),
        }));

      const periodLabel =
        dateFrom || dateTo
          ? `${dateFrom || '...'} -> ${dateTo || '...'}`
          : week && week !== 'ALL'
            ? week
            : lang === 'ar'
              ? 'كل الفترات'
              : 'Toutes périodes';

      const prompt = [
        lang === 'ar'
          ? `حلّل حصيلة التبليغات البيئية للمقاطعة الإدارية «${caDef.labelAr}» (${caDef.label}) للفترة: ${periodLabel}.`
          : `Analyse le bilan opérationnel de la Circonscription Administrative de ${caDef.label} (${caDef.labelAr}) pour la période : ${periodLabel}.`,
        `Indicateurs consolidés (signalements uniquement) : total=${total}, traités=${treated} (${rate}%), en_cours=${inProgress}, non_traités=${untreated}.`,
        `Répartition par commune : ${JSON.stringify(byCommune)}`,
        `Répartition par EPIC : ${JSON.stringify(Array.from(epicMap.values()).sort((a, b) => b.total - a.total).slice(0, 10))}`,
        `Répartition par domaine : ${JSON.stringify(Array.from(typeMap.values()).sort((a, b) => b.total - a.total).slice(0, 10))}`,
        `Points prioritaires non traités : ${JSON.stringify(hotspots)}`,
      ].join('\n');

      const systemInstruction =
        lang === 'ar'
          ? 'أنت محلل تقني في المقاطعة الإدارية بولاية الجزائر. حرّر ملخصاً تنفيذياً موجزاً ودقيقاً باللغة العربية الإدارية اعتماداً حصراً على الأرقام المقدّمة. لا تختلق أي أرقام ولا تذكر أي مهام اعتراضية. ركّز على البلديات والمؤسسات ذات أفضل أداء والنقاط ذات الأولوية.'
          : "Tu es l'analyste opérationnel d'une Circonscription Administrative de la Wilaya d'Alger (16). Rédige une synthèse concise, factuelle et en français administratif clair, strictement fondée sur les chiffres fournis. N'invente aucun chiffre et ne mentionne aucune interception réseau. Mets en relief les communes/EPIC les plus performants et les priorités restantes.";

      try {
        const ai = new GoogleGenAI({
          apiKey,
          httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
        });

        const interaction = await ai.interactions.create({
          model: 'gemini-helium',
          input: prompt,
          system_instruction: systemInstruction,
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                headline: {
                  type: 'string',
                  description: 'Titre synthétique concis (10 à 16 mots).',
                },
                overview: {
                  type: 'string',
                  description: 'Paragraphe de 2 à 3 phrases résumant le bilan CA.',
                },
                achievements: {
                  type: 'array',
                  items: { type: 'string' },
                  description: '2 à 3 points forts chiffrés de la CA.',
                },
                persistentHotspots: {
                  type: 'array',
                  items: { type: 'string' },
                  description: '2 à 3 points noirs ou communes prioritaires.',
                },
                recommendation: {
                  type: 'string',
                  description: '1 action opérationnelle concrète prioritaire.',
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
        });

        const rawText = interaction.output_text?.trim() || '';
        if (!rawText) {
          throw new Error('Empty model response');
        }
        const aiData = JSON.parse(rawText) as Record<string, unknown>;
        const generatedAt = new Date().toISOString();

        const summaryRecord: Omit<CaAiSummaryPayload, 'cached'> = {
          headline: sanitizeText(aiData.headline, 220),
          overview: sanitizeText(aiData.overview, 900),
          achievements: Array.isArray(aiData.achievements)
            ? aiData.achievements.slice(0, 4).map((x) => sanitizeText(x, 260))
            : [],
          persistentHotspots: Array.isArray(aiData.persistentHotspots)
            ? aiData.persistentHotspots
                .slice(0, 4)
                .map((x) => sanitizeText(x, 260))
            : [],
          recommendation: sanitizeText(aiData.recommendation, 320),
          generatedAt,
          periodKey: canonicalPeriodKey,
          lang,
          statsSnapshot: {
            total,
            treated,
            inProgress,
            untreated,
            rate,
          },
        };

        await db.run(
          `INSERT INTO ca_ai_summary_cache (circonscription_id, period_key, summary_json, generated_at)
           VALUES ($1, $2, $3, now())
           ON CONFLICT (circonscription_id, period_key)
           DO UPDATE SET summary_json = EXCLUDED.summary_json, generated_at = now()`,
          [user.circonscriptionId, dbCacheKey, JSON.stringify(summaryRecord)]
        );

        res.json({
          ...summaryRecord,
          cached: false,
        });
      } catch (err) {
        console.error('[ca-synthesis] generation failed:', err);
        const formatted = formatGeminiError(err);
        res.status(formatted.status).json({
          code: formatted.code,
          error: formatted.message,
        });
      }
    })
  );

  // Scoped anomaly audit/event timeline for responsable_ca (strictly filtered & safe)
  router.get(
    '/anomalies/:id/history',
    requireAuth,
    requireRole('responsable_ca'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const user = req.authUser!;
      const scope = req.authScope!;

      if (!(await hasCaPermission(db, user, 'canViewHistory'))) {
        res.status(403).json({
          code: 'FEATURE_DISABLED',
          error:
            "La consultation de l'historique est désactivée pour cette Circonscription Administrative.",
        });
        return;
      }

      const anomalyId = String(req.params.id || '').trim();
      if (!anomalyId) {
        res.status(400).json({ code: 'INVALID_ID', error: 'Identifiant invalide.' });
        return;
      }

      const row = await db.get<AnomalySummaryRow>(
        `SELECT * FROM anomalies WHERE id = $1 AND deleted_at IS NULL`,
        [anomalyId]
      );
      if (!row || !(await isSingleAnomalyVisibleToCa(db, row, scope))) {
        res.status(404).json({ code: 'NOT_FOUND', error: 'Signalement introuvable.' });
        return;
      }

      const events = await db.all<{
        id: number;
        event: string;
        from_value: string | null;
        to_value: string | null;
        comment: string | null;
        created_at: Date | string;
        user_id: number | null;
      }>(
        `SELECT id, event, from_value, to_value, comment, created_at, user_id
         FROM anomaly_events
         WHERE anomaly_id = $1
         ORDER BY created_at DESC
         LIMIT 60`,
        [anomalyId]
      );

      const userIds = Array.from(
        new Set(
          events
            .map((e) => e.user_id)
            .filter((id): id is number => typeof id === 'number' && Number.isFinite(id))
        )
      );

      const actors = userIds.length
        ? await db.all<{ id: number; full_name: string; role: string }>(
            `SELECT id, full_name, role FROM users WHERE id = ANY($1::int[])`,
            [userIds]
          )
        : [];
      const actorMap = new Map(actors.map((a) => [a.id, a]));

      const timeline = events.map((ev) => {
        const actor = ev.user_id ? actorMap.get(ev.user_id) : undefined;
        return {
          id: ev.id,
          eventType: sanitizeText(ev.event, 48),
          fromStatus: ev.from_value ? sanitizeText(ev.from_value, 64) : null,
          toStatus: ev.to_value ? sanitizeText(ev.to_value, 64) : null,
          note: ev.comment ? sanitizeText(ev.comment, 260) : null,
          actorName: actor?.full_name ? sanitizeText(actor.full_name, 80) : 'Système',
          actorRole: actor?.role ? sanitizeText(actor.role, 32) : 'system',
          createdAt: new Date(ev.created_at).toISOString(),
        };
      });

      res.json({ anomalyId, timeline });
    })
  );

  return router;
}
