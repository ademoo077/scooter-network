import {
  ANOMALY_TYPES,
  CIRCONSCRIPTIONS,
  EPICS,
  WEEKS,
} from '../src/data/anomaliesData';
import {
  ANOMALY_DOMAINS,
  ANOMALY_GROUPS,
  getDefaultTaxonomyForMacro,
  getSuggestedPriorityForDomain,
  resolveAnomalyPriority,
  resolveEpicForDomainAndCirc,
} from '../src/data/anomalyTaxonomy';
import {
  buildInitialAnomalies,
  INITIAL_SOCIAL_PAGES,
} from '../src/data/initialSeedData';
import { SOCIAL_PLATFORMS } from '../src/data/socialPagesData';
import { CirconscriptionId, EpicCode } from '../src/types/anomaly';
import {
  formatTodayFr,
  getCalendarWeeks,
  getCurrentWeekId,
  getWeekIdForDate,
  isValidWeekId,
  isoToFrDate,
  parseAnyDateToIso,
} from '../src/utils/weekCalendar';

export {
  ANOMALY_DOMAINS,
  ANOMALY_GROUPS,
  ANOMALY_TYPES,
  buildInitialAnomalies,
  CIRCONSCRIPTIONS,
  EPICS,
  formatTodayFr,
  getCalendarWeeks,
  getCurrentWeekId,
  getDefaultTaxonomyForMacro,
  getSuggestedPriorityForDomain,
  getWeekIdForDate,
  INITIAL_SOCIAL_PAGES,
  isValidWeekId,
  isoToFrDate,
  parseAnyDateToIso,
  resolveAnomalyPriority,
  resolveEpicForDomainAndCirc,
  SOCIAL_PLATFORMS,
  WEEKS,
};

export const LEGACY_COMMUNE_MAP: Record<string, string> = {
  'Alger Centre': 'Alger-Centre',
  'Djasr Kaçentina': 'Djasr Kasentina',
  Bachdjerrah: 'Bach Djerrah',
  'Béni Messous': 'Beni Messous',
  'Bouzaréah': 'Bouzareah',
  Khraïssia: 'Khraissia',
  Staouéli: 'Staoueli',
  'Dely Brahim': 'Dely Ibrahim',
  'Réghaïa': 'Reghaïa',
  Heraoua: "H'raoua",
};

export function normalizeEpicCode(rawCode: string): EpicCode {
  if (rawCode === 'EDIVAL') return 'EDEVAL';
  if (rawCode === 'HURBAL') return 'HUPE';
  return rawCode as EpicCode;
}

export const ALL_CIRCONSCRIPTION_IDS = new Set<CirconscriptionId>(
  CIRCONSCRIPTIONS.map((c) => c.id)
);

export const COMMUNES_BY_CIRC = new Map<CirconscriptionId, Set<string>>(
  CIRCONSCRIPTIONS.map((c) => [c.id, new Set(c.communes)])
);

export const COMMUNE_TO_CIRC = new Map<string, CirconscriptionId>();
for (const c of CIRCONSCRIPTIONS) {
  for (const commune of c.communes) {
    COMMUNE_TO_CIRC.set(commune, c.id);
  }
}

export function isValidCommuneInCirc(
  circonscription: CirconscriptionId,
  commune: string
): boolean {
  return COMMUNES_BY_CIRC.get(circonscription)?.has(commune) ?? false;
}

export function getAllCommunesFlat(): {
  circonscriptionId: CirconscriptionId;
  circonscriptionLabel: string;
  commune: string;
  communeAr: string;
}[] {
  const result: {
    circonscriptionId: CirconscriptionId;
    circonscriptionLabel: string;
    commune: string;
    communeAr: string;
  }[] = [];
  for (const c of CIRCONSCRIPTIONS) {
    for (const com of c.communeDetails) {
      result.push({
        circonscriptionId: c.id,
        circonscriptionLabel: c.label,
        commune: com.nameFr,
        communeAr: com.nameAr,
      });
    }
  }
  return result;
}
