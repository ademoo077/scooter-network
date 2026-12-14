import { AnomalyRecord, SocialPageRecord } from '../types/anomaly';
import { REAL_ANOMALIES, REAL_SOCIAL_PAGES } from './realData';

export function buildInitialAnomalies(): AnomalyRecord[] {
  return REAL_ANOMALIES.map((record) => ({
    ...record,
    coordinates: record.coordinates ? { ...record.coordinates } : undefined,
  }));
}

export const INITIAL_SOCIAL_PAGES: SocialPageRecord[] = REAL_SOCIAL_PAGES.map(
  (page) => ({ ...page })
);
