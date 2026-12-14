import test from 'node:test';
import assert from 'node:assert/strict';
import { buildInitialAnomalies } from './initialSeedData';
import {
  ANOMALY_DOMAINS,
  getSuggestedPriorityForDomain,
  resolveAnomalyPriority,
} from './anomalyTaxonomy';

test('every anomaly domain resolves cleanly to critique (urgent), haute (modéré), or normale (faible)', () => {
  assert.equal(ANOMALY_DOMAINS.length, 70);
  const seen = new Set<string>();

  for (const domain of ANOMALY_DOMAINS) {
    const prio = getSuggestedPriorityForDomain(
      domain.groupeOrdre,
      domain.macroType,
      domain.ordre
    );
    assert.ok(
      prio === 'critique' || prio === 'haute' || prio === 'normale',
      `Unexpected priority ${prio} for domain ${domain.ordre}`
    );
    seen.add(prio);
  }

  assert.deepEqual([...seen].sort(), ['critique', 'haute', 'normale']);
});

test('resolveAnomalyPriority differentiates domain criticality dynamically within the same group', () => {
  const records = buildInitialAnomalies();
  const base = records[0];

  // Domaine 1 (نفايات منزلية) -> Faible (normale / Vert)
  const householdWaste = resolveAnomalyPriority({
    ...base,
    priority: undefined,
    groupeOrdre: 1,
    domaineOrdre: 1,
    domaineAr: 'نفايات منزلية',
  });
  assert.equal(householdWaste, 'normale');

  // Domaine 2 (النفايات الصلبة) -> Modéré (haute / Orange)
  const solidWaste = resolveAnomalyPriority({
    ...base,
    priority: undefined,
    groupeOrdre: 1,
    domaineOrdre: 2,
    domaineAr: 'النفايات الصلبة',
  });
  assert.equal(solidWaste, 'haute');

  // Domaine 11 (تسرب مياه الصرف الصحي) -> Urgent (critique / Rouge)
  const sewageLeak = resolveAnomalyPriority({
    ...base,
    priority: undefined,
    groupeOrdre: 2,
    domaineOrdre: 11,
    domaineAr: 'تسرب مياه الصرف الصحي',
  });
  assert.equal(sewageLeak, 'critique');

  // Domaine 47 (إنهيار صخري) -> Urgent (critique / Rouge)
  const landslide = resolveAnomalyPriority({
    ...base,
    priority: undefined,
    groupeOrdre: 9,
    domaineOrdre: 47,
    domaineAr: 'إنهيار صخري',
  });
  assert.equal(landslide, 'critique');
});
