import {
  AnomalyRecord,
  AnomalyTypeMeta,
  CirconscriptionId,
  CirconscriptionMeta,
  EpicCode,
  EpicMeta,
  WeekMeta,
} from '../types/anomaly';
import { REAL_ANOMALIES } from './realData';
import { getCalendarWeeks } from '../utils/weekCalendar';

function makeCirconscription(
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
  makeCirconscription('sidi_mhamed', "Sidi M'Hamed", 'سيدي امحمد', "Sidi M'Hamed", [
    { nameFr: "Sidi M'Hamed", nameAr: 'سيدي امحمد' },
    { nameFr: 'El Madania', nameAr: 'المدنية' },
    { nameFr: 'Alger-Centre', nameAr: 'الجزائر الوسطى' },
    { nameFr: 'El Mouradia', nameAr: 'المرادية' },
  ]),
  makeCirconscription('bab_el_oued', 'Bab El Oued', 'باب الوادي', 'Bab El Oued', [
    { nameFr: 'Bab El Oued', nameAr: 'باب الوادي' },
    { nameFr: 'Oued Koriche', nameAr: 'وادي قريش' },
    { nameFr: 'Bologhine', nameAr: 'بولوغين' },
    { nameFr: 'Raïs Hamidou', nameAr: 'رئيس حميدو' },
    { nameFr: 'Casbah', nameAr: 'القصبة' },
  ]),
  makeCirconscription('hussein_dey', 'Hussein Dey', 'حسين داي', 'Hussein Dey', [
    { nameFr: 'Hussein Dey', nameAr: 'حسين داي' },
    { nameFr: 'Kouba', nameAr: 'القبة' },
    { nameFr: 'El Magharia', nameAr: 'المغارية' },
    { nameFr: 'Mohamed Belouizdad', nameAr: 'محمد بلوزداد' },
  ]),
  makeCirconscription(
    'bir_mourad_rais',
    'Bir Mourad Raïs',
    'بئر مراد رايس',
    'B. Mourad Raïs',
    [
      { nameFr: 'Bir Mourad Raïs', nameAr: 'بئر مراد رايس' },
      { nameFr: 'Birkhadem', nameAr: 'بئر خادم' },
      { nameFr: 'Djasr Kasentina', nameAr: 'جسر قسنطينة' },
      { nameFr: 'Saoula', nameAr: 'سحاولة' },
      { nameFr: 'Hydra', nameAr: 'حيدرة' },
    ]
  ),
  makeCirconscription('el_harrach', 'El Harrach', 'الحراش', 'El Harrach', [
    { nameFr: 'El Harrach', nameAr: 'الحراش' },
    { nameFr: 'Bourouba', nameAr: 'بوروبة' },
    { nameFr: 'Oued Smar', nameAr: 'وادي السمار' },
    { nameFr: 'Bach Djerrah', nameAr: 'باش جراح' },
    { nameFr: 'Mohammadia', nameAr: 'المحمدية' },
  ]),
  makeCirconscription('bouzareah', 'Bouzareah', 'بوزريعة', 'Bouzareah', [
    { nameFr: 'Bouzareah', nameAr: 'بوزريعة' },
    { nameFr: 'Beni Messous', nameAr: 'بني مسوس' },
    { nameFr: 'Ben Aknoun', nameAr: 'بن عكنون' },
    { nameFr: 'El Biar', nameAr: 'الأبيار' },
  ]),
  makeCirconscription('draria', 'Draria', 'الدرارية', 'Draria', [
    { nameFr: 'Draria', nameAr: 'الدرارية' },
    { nameFr: 'Douéra', nameAr: 'الدويرة' },
    { nameFr: 'Khraissia', nameAr: 'خرايسية' },
    { nameFr: 'Baba Hassen', nameAr: 'بابا حسن' },
    { nameFr: 'El Achour', nameAr: 'العاشور' },
  ]),
  makeCirconscription('birtouta', 'Birtouta', 'بئر توتة', 'Birtouta', [
    { nameFr: 'Birtouta', nameAr: 'بئر توتة' },
    { nameFr: 'Ouled Chebel', nameAr: 'أولاد شبل' },
    { nameFr: 'Tessala El Merdja', nameAr: 'تسالة المرجة' },
  ]),
  makeCirconscription('zeralda', 'Zéralda', 'زرالدة', 'Zéralda', [
    { nameFr: 'Zéralda', nameAr: 'زرالدة' },
    { nameFr: 'Staoueli', nameAr: 'سطاوالي' },
    { nameFr: 'Souidania', nameAr: 'سويدانية' },
  ]),
  makeCirconscription(
    'sidi_abdallah',
    'Sidi Abdallah',
    'سيدي عبد الله',
    'Sidi Abdallah',
    [
      { nameFr: 'Mahelma', nameAr: 'محالمة' },
      { nameFr: 'Rahmania', nameAr: 'الرحمانية' },
    ]
  ),
  makeCirconscription('cheraga', 'Chéraga', 'الشراقة', 'Chéraga', [
    { nameFr: 'Chéraga', nameAr: 'الشراقة' },
    { nameFr: 'Hammamet', nameAr: 'الحمامات' },
    { nameFr: 'Aïn Benian', nameAr: 'عين بنيان' },
    { nameFr: 'Ouled Fayet', nameAr: 'أولاد فايت' },
    { nameFr: 'Dely Ibrahim', nameAr: 'دالي إبراهيم' },
  ]),
  makeCirconscription('baraki', 'Baraki', 'براقي', 'Baraki', [
    { nameFr: 'Baraki', nameAr: 'براقي' },
    { nameFr: 'Sidi Moussa', nameAr: 'سيدي موسى' },
    { nameFr: 'Les Eucalyptus', nameAr: 'الكاليتوس' },
  ]),
  makeCirconscription(
    'dar_el_beida',
    'Dar El Beïda',
    'الدار البيضاء',
    'Dar El Beïda',
    [
      { nameFr: 'Dar El Beïda', nameAr: 'الدار البيضاء' },
      { nameFr: 'Bab Ezzouar', nameAr: 'باب الزوار' },
      { nameFr: 'Bordj El Kiffan', nameAr: 'برج الكيفان' },
      { nameFr: 'Bordj El Bahri', nameAr: 'برج البحري' },
    ]
  ),
  makeCirconscription('rouiba', 'Rouiba', 'الرويبة', 'Rouiba', [
    { nameFr: 'Rouiba', nameAr: 'الرويبة' },
    { nameFr: 'Reghaïa', nameAr: 'رغاية' },
    { nameFr: "H'raoua", nameAr: 'هراوة' },
    { nameFr: 'Aïn Taya', nameAr: 'عين طاية' },
    { nameFr: 'El Marsa', nameAr: 'المرسى' },
  ]),
];

export const ANOMALY_TYPES: AnomalyTypeMeta[] = [
  {
    id: 'dechets_menagers',
    labelAr: 'نفايات منزلية',
    shortLabelAr: 'نفايات منزلية',
    labelFr: 'Déchets ménagers',
    color: '#64748b',
  },
  {
    id: 'decharge_sauvage',
    labelAr: 'مفرغة عشوائية',
    shortLabelAr: 'مفرغة عشوائية',
    labelFr: 'Décharge sauvage',
    color: '#1d4ed8',
  },
  {
    id: 'regards_assainissement',
    labelAr: 'أغطية قنوات الصرف الصحي',
    shortLabelAr: 'أغطية الصرف الصحي',
    labelFr: "Regards d'assainissement",
    color: '#d97706',
  },
  {
    id: 'gravats_construction',
    labelAr: 'تراكم الردوم ومخلفات البناء',
    shortLabelAr: 'تراكم الردوم',
    labelFr: 'Gravats et déchets de chantier',
    color: '#e11d48',
  },
  {
    id: 'fuite_eaux_usees',
    labelAr: 'تسرب المياه المستعملة',
    shortLabelAr: 'تسرب المياه المستعملة',
    labelFr: "Fuite d'eaux usées",
    color: '#0d9488',
  },
];

export const EPICS: EpicMeta[] = [
  {
    code: 'ASROUT',
    displayCode: 'ASROUT',
    label: 'Voirie, Gravats & Assain.',
    fullName: 'Établissement de Maintenance des Réseaux Routiers et Assainissement',
    missionsAr: [
      'رفع النفايات: الصلبة، الردوم، مخلفات البناء، والنفايات الخضراء',
      'القضاء على المفرغات العشوائية للنفايات الصلبة والردوم',
      'تنقية البالوعات',
      'إصلاح الطرقات والأرصفة وغلق الحفر',
      'إنشاء الطرقات والأرصفة بمسافة أقل من 100 م',
      'معالجة قنوات الصرف الصحي بقطر قدره 60 سم',
    ],
    missionsFr: [
      'Enlèvement des déchets solides, gravats, déchets de chantier et déchets verts',
      'Éradication des décharges sauvages de déchets solides et gravats',
      'Curage des avaloirs',
      'Réfection des routes, trottoirs et rebouchage des nids-de-poule',
      'Réalisation de routes et trottoirs sur une distance inférieure à 100 m',
      'Traitement des conduites d’assainissement (diamètre 60 cm)',
    ],
    scopeAr: 'كل المقاطعات الإدارية لولاية الجزائر',
    scopeFr: 'Toutes les circonscriptions administratives de la Wilaya d’Alger',
    allowedCirconscriptions: 'all',
  },
  {
    code: 'NETCOM',
    displayCode: 'NETCOM',
    label: 'Collecte & Propreté (Centre)',
    fullName: 'Entreprise de Nettoyage et de Collecte des Ordures Ménagères',
    missionsAr: [
      'رفع النفايات المنزلية وما شابهها',
      'وضع وصيانة حاويات القمامة',
      'الكنس',
      'احترام مواقيت جمع النفايات',
    ],
    missionsFr: [
      'Collecte des ordures ménagères et assimilées',
      'Installation et maintenance des bacs à ordures',
      'Balayage des voies publiques',
      'Respect des horaires de collecte des déchets',
    ],
    scopeAr: 'المقاطعات الإدارية: بوزريعة، باب الوادي، سيدي أمحمد، حسين داي، الحراش، بئر مراد رايس',
    scopeFr: "Bouzaréah, Bab El Oued, Sidi M'Hamed, Hussein Dey, El Harrach, Bir Mourad Raïs",
    allowedCirconscriptions: [
      'bouzareah',
      'bab_el_oued',
      'sidi_mhamed',
      'hussein_dey',
      'el_harrach',
      'bir_mourad_rais',
    ],
  },
  {
    code: 'EDEVAL',
    displayCode: 'EDEVAL',
    label: 'Espaces Verts',
    fullName: "Établissement de Développement des Espaces Verts d'Alger",
    missionsAr: [
      'تقليم الأشجار ونزع الأعشاب الضارة',
      'العناية بالمساحات الخضراء وغرس النباتات والأزهار',
    ],
    missionsFr: [
      'Élagage des arbres et désherbage',
      'Entretien des espaces verts et plantation d’arbres et de fleurs',
    ],
    scopeAr: 'كل المقاطعات الإدارية لولاية الجزائر · حسب مخطط النشاط',
    scopeFr: 'Toutes les circonscriptions · Selon le plan d’activité',
    allowedCirconscriptions: 'all',
  },
  {
    code: 'EXTRANET',
    displayCode: 'EXTRANET',
    label: 'Collecte & Nettoiement (Périphérie)',
    fullName: 'Établissement Public de Nettoiement Urbain',
    missionsAr: [
      'رفع النفايات المنزلية وما شابهها',
      'وضع وتغيير حاويات القمامة',
      'الكنس',
      'احترام مواقيت جمع النفايات',
    ],
    missionsFr: [
      'Collecte des ordures ménagères et assimilées',
      'Installation et remplacement des bacs à ordures',
      'Balayage des voies publiques',
      'Respect des horaires de collecte des déchets',
    ],
    scopeAr: 'المقاطعات الإدارية: زرالدة، الشراقة، درارية، سيدي عبد الله، بئر توتة، براقي، الدار البيضاء، رويبة',
    scopeFr: 'Zéralda, Sidi Abdallah, Chéraga, Draria, Birtouta, Baraki, Dar El Beïda, Rouiba',
    allowedCirconscriptions: [
      'zeralda',
      'sidi_abdallah',
      'cheraga',
      'draria',
      'birtouta',
      'baraki',
      'dar_el_beida',
      'rouiba',
    ],
  },
  {
    code: 'HUPE',
    displayCode: 'HUPE',
    label: 'Hygiène, Nuisibles & Plages',
    fullName: "Établissement d'Hygiène Urbaine et de Protection de l'Environnement",
    missionsAr: [
      'القضاء على الحيوانات الضالة: كلاب، قطط، قوارض...',
      'تبخير وغسل ورش للأقبية للقضاء على مختلف أنواع الحشرات الضارة',
      'رفع النفايات والأعشاب البحرية على مستوى الشواطئ',
    ],
    missionsFr: [
      'Lutte contre les animaux errants (chiens, chats, rongeurs...)',
      'Fumigation, lavage et désinfection des caves contre les insectes nuisibles',
      'Enlèvement des déchets et algues marines au niveau des plages',
    ],
    scopeAr: 'كل المقاطعات الإدارية لولاية الجزائر · حسب مخطط النشاط',
    scopeFr: 'Toutes les circonscriptions · Selon le plan d’activité',
    allowedCirconscriptions: 'all',
  },
  {
    code: 'EMCU',
    displayCode: 'EMCU',
    label: 'Mobilier Urbain & Fontaines',
    fullName: 'Établissement de Maintenance et de Gestion du Mobilier Urbain',
    missionsAr: [
      'نافورات المياه',
      'الأثاث الحضري',
      'الرايات الوطنية',
      'المقصورات على مستوى الشواطئ',
    ],
    missionsFr: [
      'Fontaines d’eau publiques',
      'Mobilier urbain',
      'Emblèmes et drapeaux nationaux',
      'Cabines au niveau des plages',
    ],
    scopeAr: 'كل المقاطعات الإدارية لولاية الجزائر · حسب مخطط النشاط',
    scopeFr: 'Toutes les circonscriptions · Selon le plan d’activité',
    allowedCirconscriptions: 'all',
  },
  {
    code: 'EGCTU',
    displayCode: 'EGCTU',
    label: 'Circulation, Parkings & Signal.',
    fullName: 'Établissement de Gestion de la Circulation et du Transport Urbain',
    missionsAr: [
      'حضائر السيارات والشاحنات',
      'المواقف الحضرية ومواقف الحافلات',
      'طلاء ووضع الإشارات العمودية والأفقية',
      'وضع وصيانة أعمدة الحماية',
      'وضع وصيانة اللافتات',
    ],
    missionsFr: [
      'Parcs de stationnement voitures et poids lourds',
      'Aires de stationnement urbaines et arrêts de bus',
      'Peinture et pose de la signalisation verticale et horizontale',
      'Pose et maintenance des potelets de protection',
      'Pose et maintenance des panneaux signalétiques',
    ],
    scopeAr: 'كل المقاطعات الإدارية لولاية الجزائر · حسب مخطط النشاط',
    scopeFr: 'Toutes les circonscriptions · Selon le plan d’activité',
    allowedCirconscriptions: 'all',
  },
  {
    code: 'ERMA',
    displayCode: 'ERMA',
    label: 'Éclairage Public',
    fullName: "Établissement de Réalisation et de Maintenance de l'Éclairage Public",
    missionsAr: [
      'كل ما يتعلق بالإنارة العمومية: إنشاء ووضع أعمدة الإنارة، تصليح الإنارة، وتغيير المصابيح المعطلة',
    ],
    missionsFr: [
      'Éclairage public : installation de candélabres, réparation du réseau et remplacement des lampes défectueuses',
    ],
    scopeAr: 'كل المقاطعات الإدارية لولاية الجزائر ما عدا أحياء عدل في سيدي عبد الله',
    scopeFr: 'Toutes les circonscriptions sauf les cités AADL à Sidi Abdellah',
    allowedCirconscriptions: 'all',
    noteScope: 'Hors cités AADL de Sidi Abdellah',
  },
  {
    code: 'DRE_SEAAL',
    displayCode: 'DRE / SEAAL',
    label: 'Eau, Assainissement & Oueds',
    fullName: 'Direction des Ressources en Eau en coordination avec SEAAL',
    missionsAr: [
      'معالجة تسربات المياه الصالحة للشرب',
      'معالجة مياه الصرف الصحي',
      'كل ما يتعلق بالحالة العامة للأودية ومصباتها',
    ],
    missionsFr: [
      'Réparation des fuites d’eau potable',
      'Traitement des eaux usées',
      'Entretien et état général des oueds et de leurs embouchures',
    ],
    scopeAr: 'كل المقاطعات الإدارية لولاية الجزائر',
    scopeFr: 'Toutes les circonscriptions administratives de la Wilaya d’Alger',
    allowedCirconscriptions: 'all',
  },
  {
    code: 'DTP',
    displayCode: 'DTP',
    label: 'Grands Axes & Voies Rapides',
    fullName: 'Direction des Travaux Publics de la Wilaya d’Alger',
    missionsAr: [
      'إنشاء الطرقات والأرصفة بمسافة أكثر من 100 م',
      'كنس الأتربة ورفعها على مستوى الطرقات السريعة',
      'رفع النفايات الصلبة على مستوى الطرقات السريعة',
      'صيانة وتنقية البالوعات ومجاري مياه الأمطار بالطرقات السريعة',
    ],
    missionsFr: [
      'Réalisation de routes et trottoirs sur une distance > 100 m',
      'Balayage et enlèvement des terres sur les voies rapides',
      'Enlèvement des déchets solides sur les voies rapides',
      'Maintenance et curage des avaloirs et caniveaux pluviaux sur voies rapides',
    ],
    scopeAr: 'كل المقاطعات الإدارية لولاية الجزائر',
    scopeFr: 'Toutes les circonscriptions administratives de la Wilaya d’Alger',
    allowedCirconscriptions: 'all',
  },
  {
    code: 'COMMUNES',
    displayCode: 'البلديات',
    label: 'Communes (APC)',
    fullName: 'Assemblées Populaires Communales (Selon territoire de compétence)',
    missionsAr: [
      'نزع كل أشكال الاستغلال غير القانوني للطرقات والأرصفة',
      'الكنس داخل الأحياء',
      'طلاء الجدران داخل الأحياء',
    ],
    missionsFr: [
      'Suppression de toute occupation illégale des routes et trottoirs',
      'Balayage à l’intérieur des quartiers',
      'Peinture des murs à l’intérieur des quartiers',
    ],
    scopeAr: 'حسب إقليم الاختصاص',
    scopeFr: 'Selon le territoire de compétence de chaque commune',
    allowedCirconscriptions: 'all',
  },
  {
    code: 'GESTIMMO',
    displayCode: 'GESTIMMO',
    label: 'Gestion Immobilière (AADL / GESTIMMO)',
    fullName: 'Société de Gestion Immobilière (Cités AADL)',
    missionsAr: [
      'صيانة المحيط الداخلي للأحياء السكنية المدمجة',
      'إصلاح أغطية البالوعات والطرقات الداخلية داخل الأحياء المسيرة',
    ],
    missionsFr: [
      'Entretien et maintenance des cités gérées (AADL)',
      'Réparation des voiries et regards à l’intérieur des résidences',
    ],
    scopeAr: 'الأحياء السكنية المسيرة عبر ولاية الجزائر',
    scopeFr: 'Cités résidentielles gérées à travers la Wilaya d’Alger',
    allowedCirconscriptions: 'all',
  },
  {
    code: 'OPGI',
    displayCode: 'OPGI',
    label: 'OPGI (Habitat Social)',
    fullName: 'Office de Promotion et de Gestion Immobilière',
    missionsAr: [
      'صيانة البنايات والأرصفة والشبكات التابعة لحظيرة ديوان الترقية والتسيير العقاري',
    ],
    missionsFr: [
      'Maintenance des voiries, trottoirs et réseaux des cités OPGI',
    ],
    scopeAr: 'الأحياء التابعة لدواوين الترقية والتسيير العقاري',
    scopeFr: 'Cités relevant des OPGI d’Alger',
    allowedCirconscriptions: 'all',
  },
  {
    code: 'DEPTIC',
    displayCode: 'DEPTIC',
    label: 'Réseaux & Infrastructures (DEPTIC)',
    fullName: 'Direction des Équipements Publics / Réseaux Techniques',
    missionsAr: [
      'إعادة تهيئة الطرقات والأرصفة بعد أشغال الشبكات التقنية',
    ],
    missionsFr: [
      'Remise en état des chaussées après travaux sur réseaux techniques',
    ],
    scopeAr: 'كل المقاطعات الإدارية لولاية الجزائر',
    scopeFr: 'Toutes les circonscriptions administratives de la Wilaya d’Alger',
    allowedCirconscriptions: 'all',
  },
];

export function getEpicDisplayCode(code: EpicCode): string {
  return EPICS.find((e) => e.code === code)?.displayCode ?? code;
}

export const WEEKS: WeekMeta[] = getCalendarWeeks();

export function buildInitialAnomalies(): AnomalyRecord[] {
  return REAL_ANOMALIES.map((record) => ({
    ...record,
    coordinates: record.coordinates ? { ...record.coordinates } : undefined,
  }));
}

export function formatFrDecimal(value: number, decimals = 1): string {
  return value.toFixed(decimals).replace('.', ',');
}
