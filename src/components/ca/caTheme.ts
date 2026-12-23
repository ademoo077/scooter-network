import { useEffect, useState } from 'react';
import type { CaPermissionKey, CaPermissions } from '../../types/anomaly';

export const GLOBAL_THEME_STORAGE_KEY = 'wilaya_theme_v1';

export const EMPTY_CA_PERMISSIONS: CaPermissions = {
  canTreat: false,
  canRegistry: false,
  canExport: false,
  canBulkExport: false,
  canPrintPdf: false,
  canSynthesis: false,
  canAiSynthesis: false,
  canCustomizeSynthesis: false,
  canSocialPages: false,
  canMap: false,
  canViewHistory: false,
};

export const FULL_CA_PERMISSIONS: CaPermissions = {
  canTreat: true,
  canRegistry: true,
  canExport: true,
  canBulkExport: true,
  canPrintPdf: true,
  canSynthesis: true,
  canAiSynthesis: true,
  canCustomizeSynthesis: true,
  canSocialPages: true,
  canMap: true,
  canViewHistory: true,
};

export function normalizeCaPermissions(
  raw?: Partial<CaPermissions> | null
): CaPermissions {
  if (!raw) return { ...EMPTY_CA_PERMISSIONS };
  return {
    canTreat: Boolean(raw.canTreat),
    canRegistry: raw.canRegistry ?? true,
    canExport: Boolean(raw.canExport),
    canBulkExport: raw.canBulkExport ?? Boolean(raw.canExport),
    canPrintPdf: raw.canPrintPdf ?? true,
    canSynthesis: Boolean(raw.canSynthesis),
    canAiSynthesis: raw.canAiSynthesis ?? Boolean(raw.canSynthesis),
    canCustomizeSynthesis: raw.canCustomizeSynthesis ?? Boolean(raw.canSynthesis),
    canSocialPages: Boolean(raw.canSocialPages),
    canMap: Boolean(raw.canMap),
    canViewHistory: raw.canViewHistory ?? true,
  };
}

export function readGlobalDarkMode(): boolean {
  if (typeof document !== 'undefined') {
    if (document.documentElement.classList.contains('dark')) return true;
  }
  try {
    const saved = window.localStorage.getItem(GLOBAL_THEME_STORAGE_KEY);
    if (saved === 'dark') return true;
    if (saved === 'light') return false;
  } catch {
    // ignore storage access issues
  }
  return false;
}

export function applyGlobalDarkMode(nextDark: boolean): void {
  if (typeof document !== 'undefined') {
    document.documentElement.classList.toggle('dark', nextDark);
  }
  try {
    window.localStorage.setItem(GLOBAL_THEME_STORAGE_KEY, nextDark ? 'dark' : 'light');
  } catch {
    // ignore storage access issues
  }
}

/** Observes the global `<html class="dark">` flag so CA views always stay synced. */
export function useGlobalDarkMode(): [boolean, (updater: boolean | ((prev: boolean) => boolean)) => void] {
  const [isDark, setIsDark] = useState<boolean>(() => readGlobalDarkMode());

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const sync = () => {
      setIsDark(document.documentElement.classList.contains('dark'));
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });
    return () => observer.disconnect();
  }, []);

  const setGlobalDark = (updater: boolean | ((prev: boolean) => boolean)) => {
    const current =
      typeof document !== 'undefined'
        ? document.documentElement.classList.contains('dark')
        : isDark;
    const next = typeof updater === 'function' ? updater(current) : updater;
    applyGlobalDarkMode(next);
    setIsDark(next);
  };

  return [isDark, setGlobalDark];
}

export interface CaPermissionMetaItem {
  key: CaPermissionKey;
  group: 'tabs' | 'actions' | 'synthesis';
  label: string;
  description: string;
}

export const CA_PERMISSION_META: CaPermissionMetaItem[] = [
  {
    key: 'canRegistry',
    group: 'tabs',
    label: 'Onglet Registre complet',
    description: 'Accéder au registre détaillé, aux filtres avancés et au tri des signalements.',
  },
  {
    key: 'canMap',
    group: 'tabs',
    label: 'Onglet Carte satellite',
    description: 'Afficher la cartographie satellite interactive des points de la CA.',
  },
  {
    key: 'canSocialPages',
    group: 'tabs',
    label: 'Onglet Pages sociales',
    description: 'Afficher les pages et comptes sociaux rattachés aux communes de la CA.',
  },
  {
    key: 'canSynthesis',
    group: 'tabs',
    label: 'Onglet Synthèse A4',
    description: 'Consulter le rapport de synthèse officiel A4 de la circonscription.',
  },
  {
    key: 'canTreat',
    group: 'actions',
    label: 'Traitement des signalements',
    description: 'Clôturer un signalement non traité avec photo APRÈS obligatoire et commentaire.',
  },
  {
    key: 'canViewHistory',
    group: 'actions',
    label: 'Historique & journal',
    description: 'Consulter la chronologie d’audit et les commentaires sur chaque dossier.',
  },
  {
    key: 'canExport',
    group: 'actions',
    label: 'Exports CSV',
    description: 'Télécharger les listes et données consolidées au format CSV.',
  },
  {
    key: 'canBulkExport',
    group: 'actions',
    label: 'Sélection & export de lot',
    description: 'Sélectionner plusieurs dossiers dans le registre pour un export groupé.',
  },
  {
    key: 'canPrintPdf',
    group: 'actions',
    label: 'Impression & dossier PDF',
    description: 'Imprimer ou générer des dossiers synthétiques PDF depuis le registre ou le rapport.',
  },
  {
    key: 'canAiSynthesis',
    group: 'synthesis',
    label: 'Synthèse assistée par IA',
    description: 'Lancer la génération du résumé analytique IA dans la vue synthèse A4.',
  },
  {
    key: 'canCustomizeSynthesis',
    group: 'synthesis',
    label: 'Personnalisation du rapport A4',
    description: 'Ajuster les sections, filtres et présentation de la feuille A4 avant impression.',
  },
];
