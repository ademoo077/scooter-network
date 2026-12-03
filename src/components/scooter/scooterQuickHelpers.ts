import type { AnomalyDomainMeta } from '../../types/anomaly';

export type QuickCategoryIconKey =
  | 'trash'
  | 'gravats'
  | 'decharge'
  | 'egout'
  | 'eau'
  | 'route'
  | 'eclairage'
  | 'arbres';

export interface ScooterQuickCategory {
  id: string;
  domainOrdre: number;
  fallbackKeywords: string[];
  labelFr: string;
  labelAr: string;
  icon: QuickCategoryIconKey;
  tone: 'emerald' | 'amber' | 'primary' | 'ruby';
}

export const SCOOTER_QUICK_CATEGORIES: ScooterQuickCategory[] = [
  {
    id: 'ordures',
    domainOrdre: 1,
    fallbackKeywords: ['نفايات منزلية', 'حاويات'],
    labelFr: 'Ordures / Poubelle',
    labelAr: 'نفايات منزلية',
    icon: 'trash',
    tone: 'emerald',
  },
  {
    id: 'gravats',
    domainOrdre: 2,
    fallbackKeywords: ['النفايات الصلبة'],
    labelFr: 'Gravats / Solide',
    labelAr: 'نفايات صلبة / ردم',
    icon: 'gravats',
    tone: 'amber',
  },
  {
    id: 'decharge',
    domainOrdre: 3,
    fallbackKeywords: ['نفايات مختلطة'],
    labelFr: 'Décharge sauvage',
    labelAr: 'مفرغة عشوائية',
    icon: 'decharge',
    tone: 'ruby',
  },
  {
    id: 'egout',
    domainOrdre: 8,
    fallbackKeywords: ['البالوعات', 'الصرف'],
    labelFr: 'Égout / Avaloir',
    labelAr: 'بالوعة مسدودة',
    icon: 'egout',
    tone: 'primary',
  },
  {
    id: 'eau',
    domainOrdre: 28,
    fallbackKeywords: ['ركود المياه', 'تسرب المياه'],
    labelFr: 'Eau / Fuite',
    labelAr: 'ركود أو تسرب مياه',
    icon: 'eau',
    tone: 'primary',
  },
  {
    id: 'route',
    domainOrdre: 16,
    fallbackKeywords: ['الطريق', 'أرصفة'],
    labelFr: 'Route / Trou',
    labelAr: 'حفرة / طريق',
    icon: 'route',
    tone: 'amber',
  },
  {
    id: 'eclairage',
    domainOrdre: 18,
    fallbackKeywords: ['الإنارة العمومية'],
    labelFr: 'Éclairage',
    labelAr: 'إنارة عمومية',
    icon: 'eclairage',
    tone: 'amber',
  },
  {
    id: 'arbres',
    domainOrdre: 20,
    fallbackKeywords: ['المساحة الخضراء', 'الأشجار', 'حشائش'],
    labelFr: 'Arbres / Herbes',
    labelAr: 'مساحة خضراء / أشجار',
    icon: 'arbres',
    tone: 'emerald',
  },
];

export function matchQuickCategoryDomain(
  cat: ScooterQuickCategory,
  domains: AnomalyDomainMeta[]
): AnomalyDomainMeta | undefined {
  const direct = domains.find((d) => d.ordre === cat.domainOrdre);
  if (direct) return direct;
  return domains.find((d) =>
    cat.fallbackKeywords.some((kw) => d.domaineAr.includes(kw))
  );
}

export interface QuickTreatmentPreset {
  id: string;
  labelFr: string;
  labelAr: string;
}

export const QUICK_TREATMENT_PRESETS: QuickTreatmentPreset[] = [
  {
    id: 'cleaned',
    labelFr: 'Site nettoyé et déchets évacués',
    labelAr: 'تم تنظيف الموقع ورفع النفايات',
  },
  {
    id: 'unblocked',
    labelFr: 'Avaloir / regard débouché',
    labelAr: 'تم تسريح البالوعة',
  },
  {
    id: 'rubble',
    labelFr: 'Gravats enlevés · accès libre',
    labelAr: 'تم رفع الردوم وفتح الطريق',
  },
  {
    id: 'water',
    labelFr: 'Eau évacuée · zone sécurisée',
    labelAr: 'تم تصريف المياه وتأمين المكان',
  },
  {
    id: 'fixed',
    labelFr: 'Réparation terminée sur place',
    labelAr: 'تم الإصلاح في عين المكان',
  },
];

export const SCOOTER_XL_STORAGE_KEY = 'wilaya_scooter_xl_v1';

export function readScooterXlPreference(): boolean {
  try {
    return localStorage.getItem(SCOOTER_XL_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeScooterXlPreference(enabled: boolean): void {
  try {
    localStorage.setItem(SCOOTER_XL_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}
