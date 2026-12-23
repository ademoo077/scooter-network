import { describe, expect, it } from 'vitest';
import { normalizeSummaryResponse, parseSummaryPayload } from './weeklySummary';

describe('weeklySummary', () => {
  it('returns null for empty or non-object inputs', () => {
    expect(normalizeSummaryResponse({})).toBeNull();
    expect(normalizeSummaryResponse(null)).toBeNull();
    expect(normalizeSummaryResponse([])).toBeNull();
    expect(normalizeSummaryResponse('not-an-object')).toBeNull();
  });

  it('coerces missing arrays to empty arrays instead of undefined', () => {
    const normalized = normalizeSummaryResponse({
      headline: 'Tendance stable sur la wilaya',
      overview: 'Volume maîtrisé cette semaine.',
    });

    expect(normalized).not.toBeNull();
    expect(normalized!.achievements).toEqual([]);
    expect(normalized!.persistentHotspots).toEqual([]);
    expect(normalized!.recommendation).toBe('');
  });

  it('throws readable error on HTTP 200 HTML SPA fallback', () => {
    expect(() =>
      parseSummaryPayload(
        true,
        'text/html; charset=utf-8',
        '<!doctype html><html><body>SPA</body></html>'
      )
    ).toThrow(/réponse JSON valide/);
  });

  it('throws server error message when response is not ok', () => {
    expect(() =>
      parseSummaryPayload(
        false,
        'application/json',
        JSON.stringify({ error: 'Aucune clé API Gemini détectée côté serveur.' })
      )
    ).toThrow(/Aucune clé API Gemini détectée/);
  });

  it('normalizes a valid summary response', () => {
    const result = parseSummaryPayload(
      true,
      'application/json',
      JSON.stringify({
        headline: 'Forte mobilisation sur Draria',
        overview: '82 signalements analysés.',
        achievements: ['NETCOM atteint 67% de traitement', 42, '  '],
        persistentHotspots: ['Fuites AEP récurrentes à Draria'],
        recommendation: 'Prioriser SEAAL sur Draria.',
        generatedAt: '2026-11-29T10:00:00.000Z',
      })
    );

    expect(result.headline).toBe('Forte mobilisation sur Draria');
    expect(result.achievements).toEqual(['NETCOM atteint 67% de traitement']);
    expect(result.persistentHotspots).toEqual(['Fuites AEP récurrentes à Draria']);
    expect(result.recommendation).toBe('Prioriser SEAAL sur Draria.');
  });
});
