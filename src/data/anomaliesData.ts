import {
  AnomalyRecord,
  AnomalyStatus,
  AnomalyTypeId,
  AnomalyTypeMeta,
  CirconscriptionId,
  CirconscriptionMeta,
  EpicCode,
  EpicMeta,
  WeekId,
  WeekMeta,
} from '../types/anomaly';
import { getDefaultTaxonomyForMacro } from './anomalyTaxonomy';
import { INITIAL_SOCIAL_PAGES } from './socialPagesData';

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
];

export function getEpicDisplayCode(code: EpicCode): string {
  return EPICS.find((e) => e.code === code)?.displayCode ?? code;
}

export const WEEKS: WeekMeta[] = [
  {
    id: 'S48',
    label: 'Semaine 48',
    periodLabel: '22/11/2026 → 28/11/2026',
    consolidatedDate: '28/11/2026',
    previousWeekId: 'S47',
    previousWeekLabel: 'S47',
  },
  {
    id: 'S47',
    label: 'Semaine 47',
    periodLabel: '15/11/2026 → 21/11/2026',
    consolidatedDate: '21/11/2026',
    previousWeekId: 'S46',
    previousWeekLabel: 'S46',
  },
  {
    id: 'S46',
    label: 'Semaine 46',
    periodLabel: '08/11/2026 → 14/11/2026',
    consolidatedDate: '14/11/2026',
    previousWeekId: null,
    previousWeekLabel: null,
  },
];

const LOCATIONS_BY_CIRC: Record<CirconscriptionId, string[]> = {
  sidi_mhamed: [
    'Rue Didouche Mourad',
    'Place Audin',
    'Boulevard Mohamed V',
    'Rue Hassiba Ben Bouali',
    'Avenue de l’ALN',
    'Chemin Abdelkader',
    'Rue Larbi Ben M’Hidi',
    'Place du 1er Mai',
  ],
  bab_el_oued: [
    'Place des Trois Horloges',
    'Avenue du 1er Novembre',
    'Boulevard Abderrahmane Mira',
    'Rue Ali Boumendjel',
    'Front de Mer Bologhine',
    'Montée de la Casbah',
    'Rue Triolet',
  ],
  hussein_dey: [
    'Rue Tripoli',
    'Avenue de l’Indépendance',
    'Cité Garidi II',
    'Boulevard des Frères Bouadou',
    'Rue Ben Omar',
    'Esplanade Riadh El Feth',
  ],
  bir_mourad_rais: [
    'Val d’Hydra',
    'Rue Ahmed Ouaked',
    'Chemin Doudou Mokhtar',
    'Place El Qods',
    'Route de Birkhadem',
    'Rue des Frères Bouadou',
  ],
  el_harrach: [
    'Avenue du 5 Juillet',
    'Quartier Belfort',
    'Zone Industrielle Oued Smar',
    'Rue des Martyrs',
    'Cité 8 Mai 1945',
    'Boulevard Bourouba',
  ],
  zeralda: [
    'Centre-Ville Zéralda',
    'Corniche de Staoueli',
    'Route de Souidania',
  ],
  sidi_abdallah: [
    'Nouvelle Ville Sidi Abdallah',
    'Pôle Universitaire Mahelma',
    'Route de Rahmania',
  ],
  cheraga: [
    'Place Chéraga',
    'Avenue Ouled Fayet',
    'Corniche Aïn Benian',
    'Bois des Cars Dely Brahim',
  ],
  draria: [
    'Centre Draria',
    'Route de Douéra',
    'Cité El Achour',
    'Boulevard Khraïssia',
  ],
  birtouta: [
    'Place de Birtouta',
    'Route d’Ouled Chebel',
    'Tessala El Merdja Centre',
  ],
  bouzareah: [
    'Place Bouzaréah',
    'Avenue El Biar',
    'Route de Ben Aknoun',
    'Cité Béni Messous',
  ],
  baraki: [
    'Avenue de Baraki',
    'Centre Les Eucalyptus',
    'Route de Sidi Moussa',
  ],
  dar_el_beida: [
    'Quartier Bab Ezzouar',
    'Place Dar El Beïda',
    'Front de Mer Bordj El Kiffan',
    'Avenue Bordj El Bahri',
  ],
  rouiba: [
    'Zone Industrielle Rouiba',
    'Centre-Ville Réghaïa',
    'Corniche Aïn Taya',
    'Port d’El Marsa',
  ],
};

const NOTES_BY_TYPE: Record<AnomalyTypeId, string[]> = {
  dechets_menagers: [
    'Débordement de bacs à ordures en bordure de voie principale.',
    'Accumulation de sacs ménagers hors horaires de passage.',
    'Point de regroupement nécessitant un enlèvement supplémentaire.',
  ],
  decharge_sauvage: [
    'Dépôt illicite de déchets mixtes sur terrain vague urbain.',
    'Amas de déchets encombrants signalé en lisière d’espace vert.',
    'Point noir récurrent identifié lors de la tournée matinale.',
  ],
  regards_assainissement: [
    'Tampon de regard déplacé ou endommagé sur chaussée.',
    'Grille d’avaloir obstruée nécessitant curage et sécurisation.',
    'Couvercle de canalisation manquant à proximité du passage piéton.',
  ],
  gravats_construction: [
    'Dépôt de gravats et débris de démolition sur trottoir.',
    'Résidus de chantier non évacués entravant la circulation piétonne.',
    'Tas de matériaux inertes abandonnés après travaux.',
  ],
  fuite_eaux_usees: [
    'Écoulement d’eaux usées en surface suite à engorgement du collecteur.',
    'Stagnation d’eaux résiduaires signalée près d’une bouche d’égout.',
    'Débordement de regard sanitaire nécessitant intervention urgente.',
  ],
};

interface CellSpec {
  c: CirconscriptionId;
  t: AnomalyTypeId;
  e: EpicCode;
  s: AnomalyStatus;
  n: number;
}

// Exact balanced S48 matrix summing to:
// Total: 148 | Treated: 112 | Untreated: 36 (75.7%)
// Circonscriptions: Sidi M'Hamed 42/34, Bab El Oued 35/28, Hussein Dey 28/21, Bir Mourad Raïs 24/17, El Harrach 19/12
// Types: dechets_menagers 52/38, decharge_sauvage 46/36, regards_assainissement 20/14, gravats_construction 18/16, fuite_eaux_usees 12/8
// EPICs: ASROUT 38/31, NETCOM 34/27, EDIVAL 30/22, EXTRANET 26/18, HURBAL 20/14
const S48_CELLS: CellSpec[] = [
  // --- TREATED (112) ---
  // T0 -> NETCOM (27) & EXTRANET (11)
  { c: 'sidi_mhamed', t: 'dechets_menagers', e: 'NETCOM', s: 'treated', n: 10 },
  { c: 'sidi_mhamed', t: 'dechets_menagers', e: 'EXTRANET', s: 'treated', n: 2 },
  { c: 'bab_el_oued', t: 'dechets_menagers', e: 'NETCOM', s: 'treated', n: 8 },
  { c: 'bab_el_oued', t: 'dechets_menagers', e: 'EXTRANET', s: 'treated', n: 2 },
  { c: 'hussein_dey', t: 'dechets_menagers', e: 'NETCOM', s: 'treated', n: 5 },
  { c: 'hussein_dey', t: 'dechets_menagers', e: 'EXTRANET', s: 'treated', n: 2 },
  { c: 'bir_mourad_rais', t: 'dechets_menagers', e: 'NETCOM', s: 'treated', n: 2 },
  { c: 'bir_mourad_rais', t: 'dechets_menagers', e: 'EXTRANET', s: 'treated', n: 3 },
  { c: 'el_harrach', t: 'dechets_menagers', e: 'NETCOM', s: 'treated', n: 2 },
  { c: 'el_harrach', t: 'dechets_menagers', e: 'EXTRANET', s: 'treated', n: 2 },

  // T1 -> ASROUT (7), EDIVAL (22), EXTRANET (7)
  { c: 'sidi_mhamed', t: 'decharge_sauvage', e: 'ASROUT', s: 'treated', n: 3 },
  { c: 'sidi_mhamed', t: 'decharge_sauvage', e: 'EDEVAL', s: 'treated', n: 6 },
  { c: 'sidi_mhamed', t: 'decharge_sauvage', e: 'EXTRANET', s: 'treated', n: 2 },
  { c: 'bab_el_oued', t: 'decharge_sauvage', e: 'ASROUT', s: 'treated', n: 2 },
  { c: 'bab_el_oued', t: 'decharge_sauvage', e: 'EDEVAL', s: 'treated', n: 5 },
  { c: 'bab_el_oued', t: 'decharge_sauvage', e: 'EXTRANET', s: 'treated', n: 2 },
  { c: 'hussein_dey', t: 'decharge_sauvage', e: 'ASROUT', s: 'treated', n: 1 },
  { c: 'hussein_dey', t: 'decharge_sauvage', e: 'EDEVAL', s: 'treated', n: 5 },
  { c: 'hussein_dey', t: 'decharge_sauvage', e: 'EXTRANET', s: 'treated', n: 1 },
  { c: 'bir_mourad_rais', t: 'decharge_sauvage', e: 'ASROUT', s: 'treated', n: 1 },
  { c: 'bir_mourad_rais', t: 'decharge_sauvage', e: 'EDEVAL', s: 'treated', n: 3 },
  { c: 'bir_mourad_rais', t: 'decharge_sauvage', e: 'EXTRANET', s: 'treated', n: 1 },
  { c: 'el_harrach', t: 'decharge_sauvage', e: 'EDEVAL', s: 'treated', n: 3 },
  { c: 'el_harrach', t: 'decharge_sauvage', e: 'EXTRANET', s: 'treated', n: 1 },

  // T2 -> HURBAL (14)
  { c: 'sidi_mhamed', t: 'regards_assainissement', e: 'HUPE', s: 'treated', n: 4 },
  { c: 'bab_el_oued', t: 'regards_assainissement', e: 'HUPE', s: 'treated', n: 3 },
  { c: 'hussein_dey', t: 'regards_assainissement', e: 'HUPE', s: 'treated', n: 3 },
  { c: 'bir_mourad_rais', t: 'regards_assainissement', e: 'HUPE', s: 'treated', n: 2 },
  { c: 'el_harrach', t: 'regards_assainissement', e: 'HUPE', s: 'treated', n: 2 },

  // T3 -> ASROUT (16)
  { c: 'sidi_mhamed', t: 'gravats_construction', e: 'ASROUT', s: 'treated', n: 5 },
  { c: 'bab_el_oued', t: 'gravats_construction', e: 'ASROUT', s: 'treated', n: 4 },
  { c: 'hussein_dey', t: 'gravats_construction', e: 'ASROUT', s: 'treated', n: 3 },
  { c: 'bir_mourad_rais', t: 'gravats_construction', e: 'ASROUT', s: 'treated', n: 3 },
  { c: 'el_harrach', t: 'gravats_construction', e: 'ASROUT', s: 'treated', n: 1 },

  // T4 -> ASROUT (8)
  { c: 'sidi_mhamed', t: 'fuite_eaux_usees', e: 'ASROUT', s: 'treated', n: 2 },
  { c: 'bab_el_oued', t: 'fuite_eaux_usees', e: 'ASROUT', s: 'treated', n: 2 },
  { c: 'hussein_dey', t: 'fuite_eaux_usees', e: 'ASROUT', s: 'treated', n: 1 },
  { c: 'bir_mourad_rais', t: 'fuite_eaux_usees', e: 'ASROUT', s: 'treated', n: 2 },
  { c: 'el_harrach', t: 'fuite_eaux_usees', e: 'ASROUT', s: 'treated', n: 1 },

  // --- UNTREATED (36) ---
  // T0 -> NETCOM (7) & EXTRANET (7)
  { c: 'sidi_mhamed', t: 'dechets_menagers', e: 'NETCOM', s: 'untreated', n: 2 },
  { c: 'sidi_mhamed', t: 'dechets_menagers', e: 'EXTRANET', s: 'untreated', n: 1 },
  { c: 'bab_el_oued', t: 'dechets_menagers', e: 'NETCOM', s: 'untreated', n: 2 },
  { c: 'bab_el_oued', t: 'dechets_menagers', e: 'EXTRANET', s: 'untreated', n: 1 },
  { c: 'hussein_dey', t: 'dechets_menagers', e: 'NETCOM', s: 'untreated', n: 1 },
  { c: 'hussein_dey', t: 'dechets_menagers', e: 'EXTRANET', s: 'untreated', n: 2 },
  { c: 'bir_mourad_rais', t: 'dechets_menagers', e: 'NETCOM', s: 'untreated', n: 1 },
  { c: 'bir_mourad_rais', t: 'dechets_menagers', e: 'EXTRANET', s: 'untreated', n: 2 },
  { c: 'el_harrach', t: 'dechets_menagers', e: 'NETCOM', s: 'untreated', n: 1 },
  { c: 'el_harrach', t: 'dechets_menagers', e: 'EXTRANET', s: 'untreated', n: 1 },

  // T1 -> ASROUT (1), EDIVAL (8), EXTRANET (1)
  { c: 'sidi_mhamed', t: 'decharge_sauvage', e: 'ASROUT', s: 'untreated', n: 1 },
  { c: 'sidi_mhamed', t: 'decharge_sauvage', e: 'EDEVAL', s: 'untreated', n: 1 },
  { c: 'bab_el_oued', t: 'decharge_sauvage', e: 'EDEVAL', s: 'untreated', n: 2 },
  { c: 'hussein_dey', t: 'decharge_sauvage', e: 'EDEVAL', s: 'untreated', n: 2 },
  { c: 'bir_mourad_rais', t: 'decharge_sauvage', e: 'EDEVAL', s: 'untreated', n: 2 },
  { c: 'el_harrach', t: 'decharge_sauvage', e: 'EDEVAL', s: 'untreated', n: 1 },
  { c: 'el_harrach', t: 'decharge_sauvage', e: 'EXTRANET', s: 'untreated', n: 1 },

  // T2 -> HURBAL (6)
  { c: 'sidi_mhamed', t: 'regards_assainissement', e: 'HUPE', s: 'untreated', n: 1 },
  { c: 'bab_el_oued', t: 'regards_assainissement', e: 'HUPE', s: 'untreated', n: 1 },
  { c: 'hussein_dey', t: 'regards_assainissement', e: 'HUPE', s: 'untreated', n: 1 },
  { c: 'bir_mourad_rais', t: 'regards_assainissement', e: 'HUPE', s: 'untreated', n: 1 },
  { c: 'el_harrach', t: 'regards_assainissement', e: 'HUPE', s: 'untreated', n: 2 },

  // T3 -> ASROUT (2)
  { c: 'sidi_mhamed', t: 'gravats_construction', e: 'ASROUT', s: 'untreated', n: 1 },
  { c: 'hussein_dey', t: 'gravats_construction', e: 'ASROUT', s: 'untreated', n: 1 },

  // T4 -> ASROUT (4)
  { c: 'sidi_mhamed', t: 'fuite_eaux_usees', e: 'ASROUT', s: 'untreated', n: 1 },
  { c: 'bab_el_oued', t: 'fuite_eaux_usees', e: 'ASROUT', s: 'untreated', n: 1 },
  { c: 'bir_mourad_rais', t: 'fuite_eaux_usees', e: 'ASROUT', s: 'untreated', n: 1 },
  { c: 'el_harrach', t: 'fuite_eaux_usees', e: 'ASROUT', s: 'untreated', n: 1 },
];

// S47 matrix: Total 136 (148 - 12 = +12 vs S47) | Treated 98 (112 - 14 = +14 vs S47) | Rate 72.1%
const S47_CELLS: CellSpec[] = [
  { c: 'sidi_mhamed', t: 'dechets_menagers', e: 'NETCOM', s: 'treated', n: 10 },
  { c: 'sidi_mhamed', t: 'decharge_sauvage', e: 'EDEVAL', s: 'treated', n: 9 },
  { c: 'sidi_mhamed', t: 'regards_assainissement', e: 'HUPE', s: 'treated', n: 4 },
  { c: 'sidi_mhamed', t: 'gravats_construction', e: 'ASROUT', s: 'treated', n: 5 },
  { c: 'sidi_mhamed', t: 'fuite_eaux_usees', e: 'ASROUT', s: 'treated', n: 2 },
  { c: 'bab_el_oued', t: 'dechets_menagers', e: 'NETCOM', s: 'treated', n: 8 },
  { c: 'bab_el_oued', t: 'decharge_sauvage', e: 'EDEVAL', s: 'treated', n: 7 },
  { c: 'bab_el_oued', t: 'regards_assainissement', e: 'HUPE', s: 'treated', n: 3 },
  { c: 'bab_el_oued', t: 'gravats_construction', e: 'ASROUT', s: 'treated', n: 4 },
  { c: 'bab_el_oued', t: 'fuite_eaux_usees', e: 'ASROUT', s: 'treated', n: 2 },
  { c: 'hussein_dey', t: 'dechets_menagers', e: 'EXTRANET', s: 'treated', n: 6 },
  { c: 'hussein_dey', t: 'decharge_sauvage', e: 'EDEVAL', s: 'treated', n: 6 },
  { c: 'hussein_dey', t: 'regards_assainissement', e: 'HUPE', s: 'treated', n: 3 },
  { c: 'hussein_dey', t: 'gravats_construction', e: 'ASROUT', s: 'treated', n: 3 },
  { c: 'bir_mourad_rais', t: 'dechets_menagers', e: 'EXTRANET', s: 'treated', n: 6 },
  { c: 'bir_mourad_rais', t: 'decharge_sauvage', e: 'ASROUT', s: 'treated', n: 5 },
  { c: 'bir_mourad_rais', t: 'regards_assainissement', e: 'HUPE', s: 'treated', n: 2 },
  { c: 'bir_mourad_rais', t: 'gravats_construction', e: 'ASROUT', s: 'treated', n: 2 },
  { c: 'el_harrach', t: 'dechets_menagers', e: 'NETCOM', s: 'treated', n: 5 },
  { c: 'el_harrach', t: 'decharge_sauvage', e: 'EXTRANET', s: 'treated', n: 4 },
  { c: 'el_harrach', t: 'fuite_eaux_usees', e: 'ASROUT', s: 'treated', n: 2 },

  // S47 Untreated (38)
  { c: 'sidi_mhamed', t: 'dechets_menagers', e: 'NETCOM', s: 'untreated', n: 4 },
  { c: 'sidi_mhamed', t: 'decharge_sauvage', e: 'EDEVAL', s: 'untreated', n: 3 },
  { c: 'sidi_mhamed', t: 'regards_assainissement', e: 'HUPE', s: 'untreated', n: 2 },
  { c: 'bab_el_oued', t: 'dechets_menagers', e: 'EXTRANET', s: 'untreated', n: 4 },
  { c: 'bab_el_oued', t: 'decharge_sauvage', e: 'EDEVAL', s: 'untreated', n: 2 },
  { c: 'bab_el_oued', t: 'fuite_eaux_usees', e: 'ASROUT', s: 'untreated', n: 2 },
  { c: 'hussein_dey', t: 'dechets_menagers', e: 'NETCOM', s: 'untreated', n: 3 },
  { c: 'hussein_dey', t: 'decharge_sauvage', e: 'EDEVAL', s: 'untreated', n: 3 },
  { c: 'hussein_dey', t: 'regards_assainissement', e: 'HUPE', s: 'untreated', n: 2 },
  { c: 'bir_mourad_rais', t: 'dechets_menagers', e: 'EXTRANET', s: 'untreated', n: 3 },
  { c: 'bir_mourad_rais', t: 'gravats_construction', e: 'ASROUT', s: 'untreated', n: 3 },
  { c: 'el_harrach', t: 'dechets_menagers', e: 'NETCOM', s: 'untreated', n: 3 },
  { c: 'el_harrach', t: 'decharge_sauvage', e: 'EDEVAL', s: 'untreated', n: 2 },
  { c: 'el_harrach', t: 'regards_assainissement', e: 'HUPE', s: 'untreated', n: 2 },
];

// S46 matrix: Total 128 | Treated 89 | Untreated 39 (69.5%)
const S46_CELLS: CellSpec[] = [
  { c: 'sidi_mhamed', t: 'dechets_menagers', e: 'NETCOM', s: 'treated', n: 10 },
  { c: 'sidi_mhamed', t: 'decharge_sauvage', e: 'EDEVAL', s: 'treated', n: 8 },
  { c: 'sidi_mhamed', t: 'regards_assainissement', e: 'HUPE', s: 'treated', n: 4 },
  { c: 'sidi_mhamed', t: 'gravats_construction', e: 'ASROUT', s: 'treated', n: 5 },
  { c: 'bab_el_oued', t: 'dechets_menagers', e: 'NETCOM', s: 'treated', n: 8 },
  { c: 'bab_el_oued', t: 'decharge_sauvage', e: 'EDEVAL', s: 'treated', n: 6 },
  { c: 'bab_el_oued', t: 'regards_assainissement', e: 'HUPE', s: 'treated', n: 3 },
  { c: 'bab_el_oued', t: 'gravats_construction', e: 'ASROUT', s: 'treated', n: 4 },
  { c: 'hussein_dey', t: 'dechets_menagers', e: 'EXTRANET', s: 'treated', n: 6 },
  { c: 'hussein_dey', t: 'decharge_sauvage', e: 'EDEVAL', s: 'treated', n: 5 },
  { c: 'hussein_dey', t: 'regards_assainissement', e: 'HUPE', s: 'treated', n: 3 },
  { c: 'hussein_dey', t: 'fuite_eaux_usees', e: 'ASROUT', s: 'treated', n: 3 },
  { c: 'bir_mourad_rais', t: 'dechets_menagers', e: 'EXTRANET', s: 'treated', n: 5 },
  { c: 'bir_mourad_rais', t: 'decharge_sauvage', e: 'ASROUT', s: 'treated', n: 5 },
  { c: 'bir_mourad_rais', t: 'gravats_construction', e: 'ASROUT', s: 'treated', n: 4 },
  { c: 'el_harrach', t: 'dechets_menagers', e: 'NETCOM', s: 'treated', n: 4 },
  { c: 'el_harrach', t: 'decharge_sauvage', e: 'EXTRANET', s: 'treated', n: 4 },
  { c: 'el_harrach', t: 'fuite_eaux_usees', e: 'ASROUT', s: 'treated', n: 2 },

  // S46 Untreated (39)
  { c: 'sidi_mhamed', t: 'dechets_menagers', e: 'NETCOM', s: 'untreated', n: 4 },
  { c: 'sidi_mhamed', t: 'decharge_sauvage', e: 'EDEVAL', s: 'untreated', n: 4 },
  { c: 'sidi_mhamed', t: 'fuite_eaux_usees', e: 'ASROUT', s: 'untreated', n: 2 },
  { c: 'bab_el_oued', t: 'dechets_menagers', e: 'EXTRANET', s: 'untreated', n: 4 },
  { c: 'bab_el_oued', t: 'decharge_sauvage', e: 'EDEVAL', s: 'untreated', n: 3 },
  { c: 'bab_el_oued', t: 'regards_assainissement', e: 'HUPE', s: 'untreated', n: 2 },
  { c: 'hussein_dey', t: 'dechets_menagers', e: 'NETCOM', s: 'untreated', n: 3 },
  { c: 'hussein_dey', t: 'decharge_sauvage', e: 'EDEVAL', s: 'untreated', n: 3 },
  { c: 'hussein_dey', t: 'regards_assainissement', e: 'HUPE', s: 'untreated', n: 2 },
  { c: 'bir_mourad_rais', t: 'dechets_menagers', e: 'EXTRANET', s: 'untreated', n: 3 },
  { c: 'bir_mourad_rais', t: 'gravats_construction', e: 'ASROUT', s: 'untreated', n: 3 },
  { c: 'el_harrach', t: 'dechets_menagers', e: 'NETCOM', s: 'untreated', n: 3 },
  { c: 'el_harrach', t: 'regards_assainissement', e: 'HUPE', s: 'untreated', n: 3 },
];

const WEEK_START_DAY: Record<WeekId, number> = {
  S48: 22,
  S47: 15,
  S46: 8,
};

function expandCells(week: WeekId, cells: CellSpec[]): AnomalyRecord[] {
  const records: AnomalyRecord[] = [];
  const circMap = new Map(CIRCONSCRIPTIONS.map((c) => [c.id, c]));
  const pagesByCirc = new Map<CirconscriptionId, typeof INITIAL_SOCIAL_PAGES>();
  for (const p of INITIAL_SOCIAL_PAGES) {
    const arr = pagesByCirc.get(p.circonscription) ?? [];
    arr.push(p);
    pagesByCirc.set(p.circonscription, arr);
  }
  const startDay = WEEK_START_DAY[week];
  let seq = 1;

  for (const cell of cells) {
    const circMeta = circMap.get(cell.c)!;
    const locations = LOCATIONS_BY_CIRC[cell.c];
    const notes = NOTES_BY_TYPE[cell.t];
    const circPages = pagesByCirc.get(cell.c) ?? [];

    for (let i = 0; i < cell.n; i++) {
      const idx = seq;
      const dayOffset = (idx * 3 + i) % 7;
      const day = String(startDay + dayOffset).padStart(2, '0');
      const commune = circMeta.communes[(idx + i) % circMeta.communes.length];
      const location = `${locations[(idx + i) % locations.length]}, ${commune}`;
      const reportedAt = `${day}/11/2026`;
      const resolvedDay = String(
        Math.min(startDay + 6, startDay + dayOffset + 1)
      ).padStart(2, '0');

      const tax = getDefaultTaxonomyForMacro(cell.t);
      const ref = `ANO-${week}-${String(idx).padStart(3, '0')}`;
      const linkedPage =
        circPages.length > 0 && idx % 3 !== 0
          ? circPages[(idx + i) % circPages.length]
          : undefined;

      records.push({
        id: `${week}-${String(idx).padStart(3, '0')}`,
        reference: ref,
        week,
        circonscription: cell.c,
        commune,
        type: cell.t,
        groupeOrdre: tax.groupeOrdre,
        domaineOrdre: tax.domaineOrdre,
        domaineAr: tax.domaineAr,
        subTypeOrdre: tax.subTypeOrdre,
        subTypeAr: tax.subTypeAr,
        epic: cell.e,
        status: cell.s,
        reportedAt,
        resolvedAt: cell.s === 'treated' ? `${resolvedDay}/11/2026` : undefined,
        location,
        notes: notes[(idx + i) % notes.length],
        sourcePageId: linkedPage?.id,
        sourcePlatform: linkedPage?.platform,
        sourceUrl: linkedPage ? `${linkedPage.pageUrl}?post=${ref}` : undefined,
      });
      seq++;
    }
  }
  return records;
}

export function buildInitialAnomalies(): AnomalyRecord[] {
  return [
    ...expandCells('S48', S48_CELLS),
    ...expandCells('S47', S47_CELLS),
    ...expandCells('S46', S46_CELLS),
  ];
}

export function formatFrDecimal(value: number, decimals = 1): string {
  return value.toFixed(decimals).replace('.', ',');
}
