import { describe, expect, it } from 'vitest';
import { buildInitialAnomalies } from './initialSeedData';
import {
  ANOMALY_DOMAINS,
  getSuggestedPriorityForDomain,
  resolveAnomalyPriority,
} from './anomalyTaxonomy';

describe('anomalyTaxonomy', () => {
  it('resolves every anomaly domain cleanly to critique, haute, or normale', () => {
    expect(ANOMALY_DOMAINS.length).toBe(70);
    const seen = new Set<string>();

    for (const domain of ANOMALY_DOMAINS) {
      const prio = getSuggestedPriorityForDomain(
        domain.groupeOrdre,
        domain.macroType,
        domain.ordre
      );
      expect(['critique', 'haute', 'normale']).toContain(prio);
      seen.add(prio);
    }

    expect([...seen].sort()).toEqual(['critique', 'haute', 'normale']);
  });

  it('differentiates domain criticality dynamically within the same group', () => {
    const records = buildInitialAnomalies();
    const base = records[0];

    const householdWaste = resolveAnomalyPriority({
      ...base,
      priority: undefined,
      groupeOrdre: 1,
      domaineOrdre: 1,
      domaineAr: 'نفايات منزلية',
    });
    expect(householdWaste).toBe('normale');

    const solidWaste = resolveAnomalyPriority({
      ...base,
      priority: undefined,
      groupeOrdre: 1,
      domaineOrdre: 2,
      domaineAr: 'النفايات الصلبة',
    });
    expect(solidWaste).toBe('haute');

    const sewageLeak = resolveAnomalyPriority({
      ...base,
      priority: undefined,
      groupeOrdre: 2,
      domaineOrdre: 11,
      domaineAr: 'تسرب مياه الصرف الصحي',
    });
    expect(sewageLeak).toBe('critique');

    const landslide = resolveAnomalyPriority({
      ...base,
      priority: undefined,
      groupeOrdre: 9,
      domaineOrdre: 47,
      domaineAr: 'إنهيار صخري',
    });
    expect(landslide).toBe('critique');
  });
});
