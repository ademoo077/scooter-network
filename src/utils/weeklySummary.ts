import { WeeklyAiSummaryResponse } from '../types/anomaly';

function sanitizeStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

export function normalizeSummaryResponse(
  raw: unknown
): WeeklyAiSummaryResponse | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }

  const record = raw as Record<string, unknown>;
  const headline = typeof record.headline === 'string' ? record.headline.trim() : '';
  const overview = typeof record.overview === 'string' ? record.overview.trim() : '';

  if (!headline && !overview) {
    return null;
  }

  return {
    headline: headline || 'Synthèse de la période',
    overview,
    achievements: sanitizeStringList(record.achievements),
    persistentHotspots: sanitizeStringList(record.persistentHotspots),
    recommendation:
      typeof record.recommendation === 'string'
        ? record.recommendation.trim()
        : '',
    generatedAt:
      typeof record.generatedAt === 'string' && record.generatedAt.trim()
        ? record.generatedAt
        : new Date().toISOString(),
  };
}

export function parseSummaryPayload(
  ok: boolean,
  contentType: string | null,
  rawText: string
): WeeklyAiSummaryResponse {
  let parsed: unknown = null;
  const trimmed = rawText.trim();

  if (trimmed) {
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      parsed = null;
    }
  }

  if (!ok) {
    const serverError =
      parsed &&
      typeof parsed === 'object' &&
      'error' in parsed &&
      typeof (parsed as { error?: unknown }).error === 'string'
        ? (parsed as { error: string }).error.trim()
        : '';
    throw new Error(
      serverError ||
        'Impossible de générer le résumé automatique pour cette période.'
    );
  }

  const looksLikeHtml =
    (contentType && contentType.toLowerCase().includes('text/html')) ||
    trimmed.startsWith('<');

  if (!parsed || looksLikeHtml) {
    throw new Error(
      "Le service de synthèse n'a pas renvoyé une réponse JSON valide. Vérifiez que le serveur API est actif et réessayez."
    );
  }

  const normalized = normalizeSummaryResponse(parsed);
  if (!normalized) {
    throw new Error(
      'Le service de synthèse a renvoyé des données incomplètes. Réessayez dans un instant.'
    );
  }

  return normalized;
}
