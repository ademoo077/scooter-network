import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSummaryResponse, parseSummaryPayload } from './weeklySummary';

test('normalizeSummaryResponse returns null for empty or non-object inputs', () => {
  assert.equal(normalizeSummaryResponse({}), null);
  assert.equal(normalizeSummaryResponse(null), null);
  assert.equal(normalizeSummaryResponse([]), null);
  assert.equal(normalizeSummaryResponse('not-an-object'), null);
});

test('normalizeSummaryResponse coerces missing arrays to empty arrays instead of undefined', () => {
  const normalized = normalizeSummaryResponse({
    headline: 'Tendance stable sur la wilaya',
    overview: 'Volume maîtrisé cette semaine.',
  });

  assert.ok(normalized);
  assert.deepEqual(normalized.achievements, []);
  assert.deepEqual(normalized.persistentHotspots, []);
  assert.equal(normalized.recommendation, '');
});

test('parseSummaryPayload throws readable error on HTTP 200 HTML SPA fallback', () => {
  assert.throws(
    () =>
      parseSummaryPayload(
        true,
        'text/html; charset=utf-8',
        '<!doctype html><html><body>SPA</body></html>'
      ),
    /réponse JSON valide/
  );
});

test('parseSummaryPayload throws server error message when response is not ok', () => {
  assert.throws(
    () =>
      parseSummaryPayload(
        false,
        'application/json',
        JSON.stringify({ error: 'Aucune clé API Gemini détectée côté serveur.' })
      ),
    /Aucune clé API Gemini détectée/
  );
});

test('parseSummaryPayload normalizes a valid summary response', () => {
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

  assert.equal(result.headline, 'Forte mobilisation sur Draria');
  assert.deepEqual(result.achievements, ['NETCOM atteint 67% de traitement']);
  assert.deepEqual(result.persistentHotspots, ['Fuites AEP récurrentes à Draria']);
  assert.equal(result.recommendation, 'Prioriser SEAAL sur Draria.');
});
