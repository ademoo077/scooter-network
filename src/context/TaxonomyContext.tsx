import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { ANOMALY_TYPES, EPICS } from '../data/anomaliesData';
import { ANOMALY_DOMAINS, ANOMALY_GROUPS } from '../data/anomalyTaxonomy';
import type {
  AnomalyDomainMeta,
  AnomalyGroupMeta,
  AnomalyTypeMeta,
  EpicMeta,
} from '../types/anomaly';
import { api, TaxonomyData } from '../utils/api';
import { useAuth } from './AuthContext';

const FALLBACK_DOMAINS: AnomalyDomainMeta[] = ANOMALY_DOMAINS.map((domain) => ({
  ...domain,
  types: domain.types.map((type) => ({ ...type })),
}));

const FALLBACK_TAXONOMY: TaxonomyData = {
  groups: ANOMALY_GROUPS.map((group) => ({ ...group })),
  domains: FALLBACK_DOMAINS.map((domain) => ({
    ...domain,
    macroType: String(domain.macroType),
    suggestedEpic: String(domain.suggestedEpic),
    types: domain.types.map((type) => ({ ...type })),
  })),
  anomalyTypes: ANOMALY_TYPES.map((type) => ({ ...type })),
  epics: EPICS.map((epic) => ({
    ...epic,
    allowedCirconscriptions: epic.allowedCirconscriptions,
  })),
};

interface TaxonomyContextValue {
  groups: AnomalyGroupMeta[];
  domains: AnomalyDomainMeta[];
  anomalyTypes: AnomalyTypeMeta[];
  epics: EpicMeta[];
  loading: boolean;
  error: string | null;
  refreshTaxonomy: () => Promise<void>;
}

const TaxonomyContext = createContext<TaxonomyContextValue | null>(null);

export const TaxonomyProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { user } = useAuth();
  const [taxonomy, setTaxonomy] = useState<TaxonomyData>(FALLBACK_TAXONOMY);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refreshTaxonomy = useCallback(async () => {
    if (!user) {
      setTaxonomy(FALLBACK_TAXONOMY);
      return;
    }
    setLoading(true);
    try {
      const payload = await api.getReferentiel();
      setTaxonomy({
        groups: payload.groups,
        domains: payload.domains,
        anomalyTypes: payload.anomalyTypes,
        epics: payload.epics,
      });
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible de charger le référentiel dynamique.'
      );
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void refreshTaxonomy();
  }, [refreshTaxonomy]);

  const value = useMemo<TaxonomyContextValue>(
    () => ({
      groups: taxonomy.groups as AnomalyGroupMeta[],
      domains: taxonomy.domains as unknown as AnomalyDomainMeta[],
      anomalyTypes: taxonomy.anomalyTypes as unknown as AnomalyTypeMeta[],
      epics: taxonomy.epics as unknown as EpicMeta[],
      loading,
      error,
      refreshTaxonomy,
    }),
    [taxonomy, loading, error, refreshTaxonomy]
  );

  return (
    <TaxonomyContext.Provider value={value}>{children}</TaxonomyContext.Provider>
  );
};

export function useTaxonomy(): TaxonomyContextValue {
  const ctx = useContext(TaxonomyContext);
  if (!ctx) {
    throw new Error('useTaxonomy doit être utilisé dans TaxonomyProvider.');
  }
  return ctx;
}
