import {
  AnomalyDomainMeta,
  AnomalyGroupMeta,
  AnomalyPriority,
  AnomalyTypeId,
  CirconscriptionId,
  CirconscriptionMeta,
  EpicCode,
  WeekId,
} from '../types/anomaly';

function makeCirc(
  id: CirconscriptionId,
  label: string,
  labelAr: string,
  shortLabel: string,
  communeDetails: { nameFr: string; nameAr: string }[]
): CirconscriptionMeta {
  return {
    id,
    label,
    labelAr,
    shortLabel,
    communes: communeDetails.map((c) => c.nameFr),
    communeDetails,
  };
}

export const CIRCONSCRIPTIONS: CirconscriptionMeta[] = [
  makeCirc('sidi_mhamed', "Sidi M'Hamed", 'سيدي امحمد', "Sidi M'Hamed", [
    { nameFr: "Sidi M'Hamed", nameAr: 'سيدي امحمد' },
    { nameFr: 'El Madania', nameAr: 'المدنية' },
    { nameFr: 'Alger-Centre', nameAr: 'الجزائر الوسطى' },
    { nameFr: 'El Mouradia', nameAr: 'المرادية' },
  ]),
  makeCirc('bab_el_oued', 'Bab El Oued', 'باب الوادي', 'Bab El Oued', [
    { nameFr: 'Bab El Oued', nameAr: 'باب الوادي' },
    { nameFr: 'Oued Koriche', nameAr: 'وادي قريش' },
    { nameFr: 'Bologhine', nameAr: 'بولوغين' },
    { nameFr: 'Raïs Hamidou', nameAr: 'رئيس حميدو' },
    { nameFr: 'Casbah', nameAr: 'القصبة' },
  ]),
  makeCirc('hussein_dey', 'Hussein Dey', 'حسين داي', 'Hussein Dey', [
    { nameFr: 'Hussein Dey', nameAr: 'حسين داي' },
    { nameFr: 'Kouba', nameAr: 'القبة' },
    { nameFr: 'El Magharia', nameAr: 'المغارية' },
    { nameFr: 'Mohamed Belouizdad', nameAr: 'محمد بلوزداد' },
  ]),
  makeCirc('bir_mourad_rais', 'Bir Mourad Raïs', 'بئر مراد رايس', 'B. Mourad Raïs', [
    { nameFr: 'Bir Mourad Raïs', nameAr: 'بئر مراد رايس' },
    { nameFr: 'Birkhadem', nameAr: 'بئر خادم' },
    { nameFr: 'Djasr Kasentina', nameAr: 'جسر قسنطينة' },
    { nameFr: 'Saoula', nameAr: 'سحاولة' },
    { nameFr: 'Hydra', nameAr: 'حيدرة' },
  ]),
  makeCirc('el_harrach', 'El Harrach', 'الحراش', 'El Harrach', [
    { nameFr: 'El Harrach', nameAr: 'الحراش' },
    { nameFr: 'Bourouba', nameAr: 'بوروبة' },
    { nameFr: 'Oued Smar', nameAr: 'وادي السمار' },
    { nameFr: 'Bach Djerrah', nameAr: 'باش جراح' },
    { nameFr: 'Mohammadia', nameAr: 'المحمدية' },
  ]),
  makeCirc('bouzareah', 'Bouzareah', 'بوزريعة', 'Bouzareah', [
    { nameFr: 'Bouzareah', nameAr: 'بوزريعة' },
    { nameFr: 'Beni Messous', nameAr: 'بني مسوس' },
    { nameFr: 'Ben Aknoun', nameAr: 'بن عكنون' },
    { nameFr: 'El Biar', nameAr: 'الأبيار' },
  ]),
  makeCirc('draria', 'Draria', 'الدرارية', 'Draria', [
    { nameFr: 'Draria', nameAr: 'الدرارية' },
    { nameFr: 'Douéra', nameAr: 'الدويرة' },
    { nameFr: 'Khraissia', nameAr: 'خرايسية' },
    { nameFr: 'Baba Hassen', nameAr: 'بابا حسن' },
    { nameFr: 'El Achour', nameAr: 'العاشور' },
  ]),
  makeCirc('birtouta', 'Birtouta', 'بئر توتة', 'Birtouta', [
    { nameFr: 'Birtouta', nameAr: 'بئر توتة' },
    { nameFr: 'Ouled Chebel', nameAr: 'أولاد شبل' },
    { nameFr: 'Tessala El Merdja', nameAr: 'تسالة المرجة' },
  ]),
  makeCirc('zeralda', 'Zéralda', 'زرالدة', 'Zéralda', [
    { nameFr: 'Zéralda', nameAr: 'زرالدة' },
    { nameFr: 'Staoueli', nameAr: 'سطاوالي' },
    { nameFr: 'Souidania', nameAr: 'سويدانية' },
  ]),
  makeCirc('sidi_abdallah', 'Sidi Abdallah', 'سيدي عبد الله', 'Sidi Abdallah', [
    { nameFr: 'Mahelma', nameAr: 'محالمة' },
    { nameFr: 'Rahmania', nameAr: 'الرحمانية' },
  ]),
  makeCirc('cheraga', 'Chéraga', 'الشراقة', 'Chéraga', [
    { nameFr: 'Chéraga', nameAr: 'الشراقة' },
    { nameFr: 'Hammamet', nameAr: 'الحمامات' },
    { nameFr: 'Aïn Benian', nameAr: 'عين بنيان' },
    { nameFr: 'Ouled Fayet', nameAr: 'أولاد فايت' },
    { nameFr: 'Dely Ibrahim', nameAr: 'دالي إبراهيم' },
  ]),
  makeCirc('baraki', 'Baraki', 'براقي', 'Baraki', [
    { nameFr: 'Baraki', nameAr: 'براقي' },
    { nameFr: 'Sidi Moussa', nameAr: 'سيدي موسى' },
    { nameFr: 'Les Eucalyptus', nameAr: 'الكاليتوس' },
  ]),
  makeCirc('dar_el_beida', 'Dar El Beïda', 'الدار البيضاء', 'Dar El Beïda', [
    { nameFr: 'Dar El Beïda', nameAr: 'الدار البيضاء' },
    { nameFr: 'Bab Ezzouar', nameAr: 'باب الزوار' },
    { nameFr: 'Bordj El Kiffan', nameAr: 'برج الكيفان' },
    { nameFr: 'Bordj El Bahri', nameAr: 'برج البحري' },
  ]),
  makeCirc('rouiba', 'Rouiba', 'الرويبة', 'Rouiba', [
    { nameFr: 'Rouiba', nameAr: 'الرويبة' },
    { nameFr: 'Reghaïa', nameAr: 'رغاية' },
    { nameFr: "H'raoua", nameAr: 'هراوة' },
    { nameFr: 'Aïn Taya', nameAr: 'عين طاية' },
    { nameFr: 'El Marsa', nameAr: 'المرسى' },
  ]),
];

export const DEFAULT_GROUPS: AnomalyGroupMeta[] = [
  { ordre: 1, labelFr: 'Propreté et déchets', labelAr: 'النظافة والنفايات' },
  { ordre: 2, labelFr: 'Assainissement et eaux', labelAr: 'التطهير والمياه' },
  { ordre: 3, labelFr: 'Voirie et signalisation', labelAr: 'الطرق والإشارات' },
  { ordre: 4, labelFr: 'Éclairage et réseaux', labelAr: 'الإنارة والشبكات' },
  { ordre: 5, labelFr: 'Espaces verts et environnement', labelAr: 'المساحات الخضراء والبيئة' },
  { ordre: 6, labelFr: 'Bâtiments et habitat', labelAr: 'البنايات والسكن' },
  { ordre: 7, labelFr: 'Équipements et mobilier urbain', labelAr: 'التجهيزات والأثاث الحضري' },
  { ordre: 8, labelFr: 'Occupation illégale', labelAr: 'الاستغلال غير القانوني' },
  { ordre: 9, labelFr: 'Risques naturels', labelAr: 'المخاطر الطبيعية' },
];

export const DEFAULT_DOMAINS: AnomalyDomainMeta[] = [
  {
    ordre: 1,
    groupeOrdre: 1,
    labelFr: 'Ordures ménagères',
    domaineAr: 'نفايات منزلية',
    macroType: 'dechets_menagers',
    suggestedEpic: 'NETCOM',
    types: [
      { ordre: 1, labelAr: 'مفرغة عشوائية', labelFr: 'Décharge sauvage' },
      { ordre: 2, labelAr: 'تأخر في رفع النفايات', labelFr: 'Retard de collecte' },
    ],
  },
  {
    ordre: 2,
    groupeOrdre: 1,
    labelFr: 'Déchets solides & gravats',
    domaineAr: 'النفايات الصلبة',
    macroType: 'gravats_construction',
    suggestedEpic: 'ASROUT',
    types: [
      { ordre: 1, labelAr: 'مفرغة عشوائية', labelFr: 'Dépôt sauvage' },
      { ordre: 2, labelAr: 'تأخر في رفع النفايات', labelFr: 'Retard enlèvement' },
    ],
  },
  {
    ordre: 3,
    groupeOrdre: 1,
    labelFr: 'Déchets mixtes',
    domaineAr: 'نفايات مختلطة',
    macroType: 'decharge_sauvage',
    suggestedEpic: 'ASROUT',
    types: [{ ordre: 1, labelAr: 'مفرغة عشوائية', labelFr: 'Décharge sauvage' }],
  },
  {
    ordre: 8,
    groupeOrdre: 2,
    labelFr: 'Avaloirs & regards',
    domaineAr: 'البالوعات',
    macroType: 'regards_assainissement',
    suggestedEpic: 'ASROUT',
    types: [
      { ordre: 1, labelAr: 'مسدودة', labelFr: 'Obstrué' },
      { ordre: 2, labelAr: 'بدون غطاء', labelFr: 'Sans tampon' },
      { ordre: 3, labelAr: 'محطمة', labelFr: 'Endommagé' },
    ],
  },
  {
    ordre: 16,
    groupeOrdre: 3,
    labelFr: 'Chaussée & nids-de-poule',
    domaineAr: 'تدهور الطريق',
    macroType: 'gravats_construction',
    suggestedEpic: 'ASROUT',
    types: [{ ordre: 1, labelAr: 'حفر في الطريق', labelFr: 'Nids-de-poule' }],
  },
  {
    ordre: 18,
    groupeOrdre: 4,
    labelFr: 'Éclairage public',
    domaineAr: 'الإنارة العمومية',
    macroType: 'regards_assainissement',
    suggestedEpic: 'ERMA',
    types: [{ ordre: 1, labelAr: 'مصباح معطل', labelFr: 'Lampe en panne' }],
  },
  {
    ordre: 20,
    groupeOrdre: 5,
    labelFr: 'Espaces verts & arbres',
    domaineAr: 'المساحة الخضراء',
    macroType: 'decharge_sauvage',
    suggestedEpic: 'EDEVAL',
    types: [{ ordre: 1, labelAr: 'أشجار تحتاج تقليم', labelFr: 'Élagage requis' }],
  },
  {
    ordre: 28,
    groupeOrdre: 2,
    labelFr: "Fuites & stagnation d'eau",
    domaineAr: 'تسرب المياه',
    macroType: 'fuite_eaux_usees',
    suggestedEpic: 'DRE_SEAAL',
    types: [{ ordre: 1, labelAr: 'تسرب المياه المستعملة', labelFr: 'Fuite eaux usées' }],
  },
];

export const ALL_EPICS: EpicCode[] = [
  'NETCOM',
  'EXTRANET',
  'ASROUT',
  'EDEVAL',
  'HUPE',
  'ERMA',
  'DRE_SEAAL',
  'DTP',
  'EGCTU',
  'EMCU',
  'COMMUNES',
  'GESTIMMO',
  'OPGI',
  'DEPTIC',
];

const NETCOM_CIRCS = new Set<CirconscriptionId>([
  'bouzareah',
  'bab_el_oued',
  'sidi_mhamed',
  'hussein_dey',
  'el_harrach',
  'bir_mourad_rais',
]);

export function resolveEpicForDomainAndCirc(
  suggestedEpic: EpicCode | string,
  circId: CirconscriptionId
): EpicCode {
  if (suggestedEpic === 'NETCOM' || suggestedEpic === 'EXTRANET') {
    return NETCOM_CIRCS.has(circId) ? 'NETCOM' : 'EXTRANET';
  }
  return (suggestedEpic as EpicCode) || 'NETCOM';
}

export function getSuggestedPriorityForDomain(
  groupeOrdre: number,
  macroType: AnomalyTypeId | string,
  domaineOrdre: number
): AnomalyPriority {
  if (domaineOrdre === 8 || domaineOrdre === 9 || domaineOrdre === 28) {
    return 'critique';
  }
  if (groupeOrdre === 2 || groupeOrdre === 9 || macroType === 'fuite_eaux_usees') {
    return 'haute';
  }
  return 'haute';
}

export interface ScooterQuickCategory {
  id: string;
  domainOrdre: number;
  fallbackKeywords: string[];
  labelFr: string;
  labelAr: string;
  iconName:
    | 'trash-outline'
    | 'hammer-outline'
    | 'layers-outline'
    | 'water-outline'
    | 'rainy-outline'
    | 'construct-outline'
    | 'bulb-outline'
    | 'leaf-outline';
  tone: 'emerald' | 'amber' | 'primary' | 'ruby';
}

export const SCOOTER_QUICK_CATEGORIES: ScooterQuickCategory[] = [
  {
    id: 'ordures',
    domainOrdre: 1,
    fallbackKeywords: ['نفايات منزلية', 'حاويات'],
    labelFr: 'Ordures / Poubelle',
    labelAr: 'نفايات منزلية',
    iconName: 'trash-outline',
    tone: 'emerald',
  },
  {
    id: 'gravats',
    domainOrdre: 2,
    fallbackKeywords: ['النفايات الصلبة'],
    labelFr: 'Gravats / Solide',
    labelAr: 'نفايات صلبة / ردم',
    iconName: 'hammer-outline',
    tone: 'amber',
  },
  {
    id: 'decharge',
    domainOrdre: 3,
    fallbackKeywords: ['نفايات مختلطة'],
    labelFr: 'Décharge sauvage',
    labelAr: 'مفرغة عشوائية',
    iconName: 'layers-outline',
    tone: 'ruby',
  },
  {
    id: 'egout',
    domainOrdre: 8,
    fallbackKeywords: ['البالوعات', 'الصرف'],
    labelFr: 'Égout / Avaloir',
    labelAr: 'بالوعة مسدودة',
    iconName: 'water-outline',
    tone: 'primary',
  },
  {
    id: 'eau',
    domainOrdre: 28,
    fallbackKeywords: ['ركود المياه', 'تسرب المياه'],
    labelFr: 'Eau / Fuite',
    labelAr: 'ركود أو تسرب مياه',
    iconName: 'rainy-outline',
    tone: 'primary',
  },
  {
    id: 'route',
    domainOrdre: 16,
    fallbackKeywords: ['الطريق', 'أرصفة'],
    labelFr: 'Route / Trou',
    labelAr: 'حفرة / طريق',
    iconName: 'construct-outline',
    tone: 'amber',
  },
  {
    id: 'eclairage',
    domainOrdre: 18,
    fallbackKeywords: ['الإنارة العمومية'],
    labelFr: 'Éclairage',
    labelAr: 'إنارة عمومية',
    iconName: 'bulb-outline',
    tone: 'amber',
  },
  {
    id: 'arbres',
    domainOrdre: 20,
    fallbackKeywords: ['المساحة الخضراء', 'الأشجار', 'حشائش'],
    labelFr: 'Arbres / Herbes',
    labelAr: 'مساحة خضراء / أشجار',
    iconName: 'leaf-outline',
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

export const QUICK_TREATMENT_PRESETS = [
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

export const ALGIERS_CENTER = {
  latitude: 36.7538,
  longitude: 3.0588,
};

export const ALGIERS_BOUNDS = {
  north: 36.86,
  south: 36.62,
  west: 2.8,
  east: 3.35,
} as const;

export function isInAlgiers(point: { lat: number; lng: number }): boolean {
  return (
    point.lat <= ALGIERS_BOUNDS.north &&
    point.lat >= ALGIERS_BOUNDS.south &&
    point.lng <= ALGIERS_BOUNDS.east &&
    point.lng >= ALGIERS_BOUNDS.west
  );
}

export function haversineMeters(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const R = 6371000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const sin1 = Math.sin(dLat / 2);
  const sin2 = Math.sin(dLng / 2);
  const h = sin1 * sin1 + Math.cos(lat1) * Math.cos(lat2) * sin2 * sin2;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

export function matchAlgiersAdminFromText(text: string): {
  circonscription?: CirconscriptionId;
  commune?: string;
} {
  const normalized = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  for (const circ of CIRCONSCRIPTIONS) {
    for (const com of circ.communeDetails) {
      const nFr = com.nameFr
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
      if (normalized.includes(nFr) || text.includes(com.nameAr)) {
        return { circonscription: circ.id, commune: com.nameFr };
      }
    }
  }
  return {};
}

// Wilaya calendar weeks (Sunday -> Saturday, S46 anchored on 2026-11-08)
const DAY_MS = 86_400_000;
const WEEK_MS = 7 * DAY_MS;
const ANCHOR_UTC_MS = Date.UTC(2026, 10, 8);
const ANCHOR_WEEK_NUM = 46;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatTodayFr(refDate: Date = new Date()): string {
  return `${pad2(refDate.getDate())}/${pad2(refDate.getMonth() + 1)}/${refDate.getFullYear()}`;
}

export function getCurrentWeekId(refDate: Date = new Date()): WeekId {
  const utc = Date.UTC(refDate.getFullYear(), refDate.getMonth(), refDate.getDate());
  const offset = Math.floor((utc - ANCHOR_UTC_MS) / WEEK_MS);
  const startUtc = ANCHOR_UTC_MS + offset * WEEK_MS;
  const startYear = new Date(startUtc).getUTCFullYear();
  if (startYear === 2026) {
    return `S${pad2(ANCHOR_WEEK_NUM + offset)}`;
  }
  const jan1 = Date.UTC(startYear, 0, 1);
  const dow = new Date(jan1).getUTCDay();
  const firstSun = jan1 + ((7 - dow) % 7) * DAY_MS;
  const weekNum = Math.floor((startUtc - firstSun) / WEEK_MS) + 1;
  return `${startYear}-S${pad2(weekNum)}`;
}
