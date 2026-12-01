import {
  AnomalyDomainMeta,
  AnomalyGroupMeta,
  AnomalyPriority,
  AnomalyRecord,
  AnomalyTypeId,
  CirconscriptionId,
  EpicCode,
} from '../types/anomaly';

export const ANOMALY_GROUPS: AnomalyGroupMeta[] = [
  { ordre: 1, labelFr: 'Propreté et déchets', labelAr: 'النظافة والنفايات' },
  { ordre: 2, labelFr: 'Assainissement et eaux', labelAr: 'التطهير والمياه' },
  { ordre: 3, labelFr: 'Voirie et signalisation', labelAr: 'الطرق والإشارات' },
  { ordre: 4, labelFr: 'Éclairage et réseaux', labelAr: 'الإنارة والشبكات' },
  {
    ordre: 5,
    labelFr: 'Espaces verts et environnement',
    labelAr: 'المساحات الخضراء والبيئة',
  },
  { ordre: 6, labelFr: 'Bâtiments et habitat', labelAr: 'البنايات والسكن' },
  {
    ordre: 7,
    labelFr: 'Équipements et mobilier urbain',
    labelAr: 'التجهيزات والأثاث الحضري',
  },
  { ordre: 8, labelFr: 'Occupation illégale', labelAr: 'الاستغلال غير القانوني' },
  { ordre: 9, labelFr: 'Risques naturels', labelAr: 'المخاطر الطبيعية' },
];

export const ANOMALY_DOMAINS: AnomalyDomainMeta[] = [
  {
    ordre: 1,
    groupeOrdre: 1,
    domaineAr: 'نفايات منزلية',
    macroType: 'dechets_menagers',
    suggestedEpic: 'NETCOM',
    types: [
      { ordre: 1, labelAr: 'مفرغة عشوائية' },
      { ordre: 2, labelAr: 'تأخر في رفع النفايات' },
    ],
  },
  {
    ordre: 2,
    groupeOrdre: 1,
    domaineAr: 'النفايات الصلبة',
    macroType: 'gravats_construction',
    suggestedEpic: 'ASROUT',
    types: [
      { ordre: 1, labelAr: 'مفرغة عشوائية' },
      { ordre: 2, labelAr: 'تأخر في رفع النفايات' },
    ],
  },
  {
    ordre: 3,
    groupeOrdre: 1,
    domaineAr: 'نفايات مختلطة',
    macroType: 'decharge_sauvage',
    suggestedEpic: 'ASROUT',
    types: [
      { ordre: 1, labelAr: 'مفرغة عشوائية' },
      { ordre: 2, labelAr: 'تأخر في رفع النفايات' },
    ],
  },
  {
    ordre: 4,
    groupeOrdre: 1,
    domaineAr: 'نفايات خضراء',
    macroType: 'decharge_sauvage',
    suggestedEpic: 'ASROUT',
    types: [
      { ordre: 1, labelAr: 'مفرغة عشوائية' },
      { ordre: 2, labelAr: 'تأخر في رفع النفايات' },
    ],
  },
  {
    ordre: 5,
    groupeOrdre: 1,
    domaineAr: 'عملية الكنس',
    macroType: 'dechets_menagers',
    suggestedEpic: 'NETCOM',
    types: [{ ordre: 1, labelAr: 'نقص في عملية الكنس' }],
  },
  {
    ordre: 6,
    groupeOrdre: 1,
    domaineAr: 'حاويات القمامة',
    macroType: 'dechets_menagers',
    suggestedEpic: 'NETCOM',
    types: [
      { ordre: 1, labelAr: 'غياب الحاويات' },
      { ordre: 2, labelAr: 'نقص في الحاويات' },
      { ordre: 3, labelAr: 'إهتراء الحاويات' },
    ],
  },
  {
    ordre: 7,
    groupeOrdre: 1,
    domaineAr: 'مخلفات بحرية',
    macroType: 'decharge_sauvage',
    suggestedEpic: 'HUPE',
    types: [{ ordre: 1, labelAr: 'أعشاب بحرية' }],
  },
  {
    ordre: 8,
    groupeOrdre: 2,
    domaineAr: 'البالوعات',
    macroType: 'regards_assainissement',
    suggestedEpic: 'ASROUT',
    types: [
      { ordre: 1, labelAr: 'مسدودة' },
      { ordre: 2, labelAr: 'بدون غطاء' },
      { ordre: 3, labelAr: 'محطمة' },
    ],
  },
  {
    ordre: 9,
    groupeOrdre: 2,
    domaineAr: 'أغطية قنوات الصرف الصحي',
    macroType: 'regards_assainissement',
    suggestedEpic: 'DRE_SEAAL',
    types: [
      { ordre: 1, labelAr: 'غياب الغطاء' },
      { ordre: 2, labelAr: 'مهترئة' },
      { ordre: 3, labelAr: 'مسدودة' },
    ],
  },
  {
    ordre: 10,
    groupeOrdre: 2,
    domaineAr: 'تسرب المياه الصالحة للشرب',
    macroType: 'fuite_eaux_usees',
    suggestedEpic: 'DRE_SEAAL',
    types: [{ ordre: 1, labelAr: 'عام' }],
  },
  {
    ordre: 11,
    groupeOrdre: 2,
    domaineAr: 'تسرب مياه الصرف الصحي',
    macroType: 'fuite_eaux_usees',
    suggestedEpic: 'DRE_SEAAL',
    types: [
      { ordre: 1, labelAr: 'مجمع مياه الصرف الصحي' },
      { ordre: 2, labelAr: 'مجمع مياه الصرف الصحي ومياه الأمطار' },
      { ordre: 3, labelAr: 'مجمع مياه الصرف الصحي للمسبح' },
      { ordre: 4, labelAr: 'تسرب الصرف الصحي الفردي' },
      { ordre: 5, labelAr: 'مجمع محطة الرفع' },
    ],
  },
  {
    ordre: 12,
    groupeOrdre: 2,
    domaineAr: 'خزان الصرف الصحي',
    macroType: 'fuite_eaux_usees',
    suggestedEpic: 'DRE_SEAAL',
    types: [
      { ordre: 1, labelAr: 'المتدفق' },
      { ordre: 2, labelAr: 'غير المتدفق' },
    ],
  },
  {
    ordre: 13,
    groupeOrdre: 3,
    domaineAr: 'الإشارات العمودية',
    macroType: 'gravats_construction',
    suggestedEpic: 'EGCTU',
    types: [
      { ordre: 1, labelAr: 'محطمة' },
      { ordre: 2, labelAr: 'آيلة للسقوط' },
      { ordre: 3, labelAr: 'محجوبة عن الرؤية' },
    ],
  },
  {
    ordre: 14,
    groupeOrdre: 3,
    domaineAr: 'الإشارات الأفقية',
    macroType: 'gravats_construction',
    suggestedEpic: 'EGCTU',
    types: [{ ordre: 1, labelAr: 'نقص في الطلاء' }],
  },
  {
    ordre: 15,
    groupeOrdre: 3,
    domaineAr: 'واقيات مواقف الحافلات',
    macroType: 'gravats_construction',
    suggestedEpic: 'EGCTU',
    types: [
      { ordre: 1, labelAr: 'تحطم الواقية' },
      { ordre: 2, labelAr: 'غياب الواقية' },
      { ordre: 3, labelAr: 'غياب لافتة إسم الموقف' },
      { ordre: 4, labelAr: 'وجود كتابات على الواقية' },
    ],
  },
  {
    ordre: 16,
    groupeOrdre: 3,
    domaineAr: 'الطريق',
    macroType: 'gravats_construction',
    suggestedEpic: 'ASROUT',
    types: [
      { ordre: 1, labelAr: 'حفرة' },
      { ordre: 2, labelAr: 'إهتراء' },
      { ordre: 3, labelAr: 'عدم صيانة الطريق بعد إنتهاء الأشغال' },
    ],
  },
  {
    ordre: 17,
    groupeOrdre: 3,
    domaineAr: 'أرصفة',
    macroType: 'gravats_construction',
    suggestedEpic: 'ASROUT',
    types: [
      { ordre: 1, labelAr: 'حفرة' },
      { ordre: 2, labelAr: 'إهتراء' },
      { ordre: 3, labelAr: 'عدم صيانة الرصيف بعد إنتهاء الأشغال' },
      { ordre: 4, labelAr: 'نقص في طلاء حواف الرصيف' },
      { ordre: 5, labelAr: 'نقص في غسل الرصيف' },
    ],
  },
  {
    ordre: 18,
    groupeOrdre: 4,
    domaineAr: 'الإنارة العمومية',
    macroType: 'regards_assainissement',
    suggestedEpic: 'ERMA',
    types: [
      { ordre: 1, labelAr: 'مصابيح محطمة' },
      { ordre: 2, labelAr: 'مصابيح معطلة' },
      { ordre: 3, labelAr: 'عمود إنارة مهترئ' },
      { ordre: 4, labelAr: 'عمود إنارة آيل للسقوط' },
      { ordre: 5, labelAr: 'غياب الإنارة' },
      { ordre: 6, labelAr: 'نقص في طلاء عمود الإنارة' },
      { ordre: 7, labelAr: 'بروز أسلاك الكهرباء من عمود الإنارة' },
    ],
  },
  {
    ordre: 19,
    groupeOrdre: 5,
    domaineAr: 'حشائش ضارة',
    macroType: 'decharge_sauvage',
    suggestedEpic: 'EDEVAL',
    types: [{ ordre: 1, labelAr: 'وجود حشائش ضارة' }],
  },
  {
    ordre: 20,
    groupeOrdre: 5,
    domaineAr: 'نقص في العناية بالمساحة الخضراء',
    macroType: 'decharge_sauvage',
    suggestedEpic: 'EDEVAL',
    types: [
      { ordre: 1, labelAr: 'نقص في العناية' },
      { ordre: 2, labelAr: 'نقص في الري' },
      { ordre: 3, labelAr: 'نقص في تقليم الأشجار' },
    ],
  },
  {
    ordre: 21,
    groupeOrdre: 5,
    domaineAr: 'العناية بالأشجار',
    macroType: 'decharge_sauvage',
    suggestedEpic: 'EDEVAL',
    types: [
      { ordre: 1, labelAr: 'نقص في تقليم الأشجار' },
      { ordre: 2, labelAr: 'غياب دواعم الأشجار' },
      { ordre: 3, labelAr: 'شجرة آيلة للسقوط' },
      { ordre: 4, labelAr: 'نقص في تجيير جذوع الأشجار' },
      { ordre: 5, labelAr: 'تجيير غير مطابق للمعايير' },
    ],
  },
  {
    ordre: 22,
    groupeOrdre: 4,
    domaineAr: 'حالة الأعمدة الكهربائية',
    macroType: 'regards_assainissement',
    suggestedEpic: 'ERMA',
    types: [
      { ordre: 1, labelAr: 'عمود آيل للسقوط' },
      { ordre: 2, labelAr: 'بروز الأسلاك' },
      { ordre: 3, labelAr: 'عمود مهترئ' },
    ],
  },
  {
    ordre: 23,
    groupeOrdre: 3,
    domaineAr: 'أشغال طور الإنجاز',
    macroType: 'gravats_construction',
    suggestedEpic: 'ASROUT',
    types: [{ ordre: 1, labelAr: 'عام' }],
  },
  {
    ordre: 24,
    groupeOrdre: 7,
    domaineAr: 'الرايات الوطنية',
    macroType: 'regards_assainissement',
    suggestedEpic: 'EMCU',
    types: [
      { ordre: 1, labelAr: 'غياب الراية' },
      { ordre: 2, labelAr: 'راية ممزقة' },
      { ordre: 3, labelAr: 'عمود الراية مهترئ' },
      { ordre: 4, labelAr: 'عمود الراية آيل للسقوط' },
    ],
  },
  {
    ordre: 25,
    groupeOrdre: 2,
    domaineAr: 'أودية',
    macroType: 'fuite_eaux_usees',
    suggestedEpic: 'DRE_SEAAL',
    types: [
      { ordre: 1, labelAr: 'إنسداد الأنابيب الإسمنتية' },
      { ordre: 2, labelAr: 'الصب المباشر لمياه الوادي' },
    ],
  },
  {
    ordre: 26,
    groupeOrdre: 3,
    domaineAr: 'حواجز حديدية',
    macroType: 'gravats_construction',
    suggestedEpic: 'EGCTU',
    types: [
      { ordre: 1, labelAr: 'نقص في الطلاء' },
      { ordre: 2, labelAr: 'غياب الحواجز' },
      { ordre: 3, labelAr: 'حاجز مهترئ' },
    ],
  },
  {
    ordre: 27,
    groupeOrdre: 3,
    domaineAr: 'حواجز إسمنتية',
    macroType: 'gravats_construction',
    suggestedEpic: 'EGCTU',
    types: [
      { ordre: 1, labelAr: 'نقص في الطلاء' },
      { ordre: 2, labelAr: 'حاجز مهترئ' },
      { ordre: 3, labelAr: 'غياب الحواجز' },
    ],
  },
  {
    ordre: 28,
    groupeOrdre: 2,
    domaineAr: 'ركود المياه',
    macroType: 'fuite_eaux_usees',
    suggestedEpic: 'DRE_SEAAL',
    types: [{ ordre: 1, labelAr: 'عام' }],
  },
  {
    ordre: 29,
    groupeOrdre: 3,
    domaineAr: 'سيارات مهترئة',
    macroType: 'decharge_sauvage',
    suggestedEpic: 'COMMUNES',
    types: [
      { ordre: 1, labelAr: 'بدون لوحة ترقيم' },
      { ordre: 2, labelAr: 'بلوحة ترقيم' },
    ],
  },
  {
    ordre: 30,
    groupeOrdre: 8,
    domaineAr: 'الإستغلال الغير قانوني للطريق العام',
    macroType: 'decharge_sauvage',
    suggestedEpic: 'COMMUNES',
    types: [
      { ordre: 1, labelAr: 'حواجز' },
      { ordre: 2, labelAr: 'بيع العشوائي للخضر والفواكه' },
      { ordre: 3, labelAr: 'إستحواذ غير قانوني (تمديد البناية)' },
    ],
  },
  {
    ordre: 31,
    groupeOrdre: 8,
    domaineAr: 'الإستغلال الغير قانوني للشواطئ',
    macroType: 'decharge_sauvage',
    suggestedEpic: 'COMMUNES',
    types: [
      { ordre: 1, labelAr: 'المظلات والكراسي' },
      { ordre: 2, labelAr: 'مواقف السيارات' },
    ],
  },
  {
    ordre: 32,
    groupeOrdre: 2,
    domaineAr: 'أقبية العمارات',
    macroType: 'fuite_eaux_usees',
    suggestedEpic: 'HUPE',
    types: [
      { ordre: 1, labelAr: 'تسرب مياه الصرف الصحي' },
      { ordre: 2, labelAr: 'مهترئة' },
    ],
  },
  {
    ordre: 33,
    groupeOrdre: 4,
    domaineAr: 'أقبية الأسلاك الهاتفية',
    macroType: 'regards_assainissement',
    suggestedEpic: 'ASROUT',
    types: [
      { ordre: 1, labelAr: 'غطاء القبو محطم' },
      { ordre: 2, labelAr: 'غياب الغطاء' },
      { ordre: 3, labelAr: 'بروز الأسلاك' },
    ],
  },
  {
    ordre: 34,
    groupeOrdre: 2,
    domaineAr: 'مجاري مياه الأمطار',
    macroType: 'regards_assainissement',
    suggestedEpic: 'DTP',
    types: [
      { ordre: 1, labelAr: 'غياب الغطاء' },
      { ordre: 2, labelAr: 'مجرى المياه مسدود' },
    ],
  },
  {
    ordre: 35,
    groupeOrdre: 7,
    domaineAr: 'الساعات',
    macroType: 'regards_assainissement',
    suggestedEpic: 'EMCU',
    types: [
      { ordre: 1, labelAr: 'معطلة' },
      { ordre: 2, labelAr: 'مهترئة' },
    ],
  },
  {
    ordre: 36,
    groupeOrdre: 4,
    domaineAr: 'عمود أسلاك الهاتف',
    macroType: 'regards_assainissement',
    suggestedEpic: 'ERMA',
    types: [
      { ordre: 1, labelAr: 'عمود آيل للسقوط' },
      { ordre: 2, labelAr: 'بروز الأسلاك' },
      { ordre: 3, labelAr: 'عمود مهترئ' },
    ],
  },
  {
    ordre: 37,
    groupeOrdre: 6,
    domaineAr: 'واجهات المباني',
    macroType: 'gravats_construction',
    suggestedEpic: 'COMMUNES',
    types: [
      { ordre: 1, labelAr: 'جدار آيل للسقوط' },
      { ordre: 2, labelAr: 'شرفة منزل آيلة للسقوط' },
      { ordre: 3, labelAr: 'جدار مهترئ' },
      { ordre: 4, labelAr: 'كتابات على الجدران' },
      { ordre: 5, labelAr: 'نقص في الطلاء' },
    ],
  },
  {
    ordre: 38,
    groupeOrdre: 3,
    domaineAr: 'مدخل الموقف',
    macroType: 'gravats_construction',
    suggestedEpic: 'EGCTU',
    types: [
      { ordre: 1, labelAr: 'غياب الافتة' },
      { ordre: 2, labelAr: 'غير مهيأ' },
      { ordre: 3, labelAr: 'لافتة مهترئة' },
    ],
  },
  {
    ordre: 39,
    groupeOrdre: 6,
    domaineAr: 'بناية مهدمة',
    macroType: 'gravats_construction',
    suggestedEpic: 'ASROUT',
    types: [{ ordre: 1, labelAr: 'عام' }],
  },
  {
    ordre: 40,
    groupeOrdre: 3,
    domaineAr: 'جسر المشاة',
    macroType: 'gravats_construction',
    suggestedEpic: 'DTP',
    types: [
      { ordre: 1, labelAr: 'تحطم جزء من الجسر' },
      { ordre: 2, labelAr: 'إهتراء أرضية الجسر' },
      { ordre: 3, labelAr: 'إهتراء الدرج' },
      { ordre: 4, labelAr: 'إهتراء حاجز الحماية' },
    ],
  },
  {
    ordre: 41,
    groupeOrdre: 5,
    domaineAr: 'حيونات ظالة',
    macroType: 'decharge_sauvage',
    suggestedEpic: 'HUPE',
    types: [
      { ordre: 1, labelAr: 'كلاب' },
      { ordre: 2, labelAr: 'قطط' },
      { ordre: 3, labelAr: 'خنازير' },
    ],
  },
  {
    ordre: 42,
    groupeOrdre: 7,
    domaineAr: 'مقاعد عمومية',
    macroType: 'gravats_construction',
    suggestedEpic: 'EMCU',
    types: [{ ordre: 1, labelAr: 'مقاعد مهترئة' }],
  },
  {
    ordre: 43,
    groupeOrdre: 7,
    domaineAr: 'نافورات المياه',
    macroType: 'fuite_eaux_usees',
    suggestedEpic: 'EMCU',
    types: [
      { ordre: 1, labelAr: 'نافورة معطلة' },
      { ordre: 2, labelAr: 'نافورة متسخة' },
      { ordre: 3, labelAr: 'تسرب مياه النافورة' },
    ],
  },
  {
    ordre: 44,
    groupeOrdre: 7,
    domaineAr: 'لافتات إشهارية',
    macroType: 'regards_assainissement',
    suggestedEpic: 'EGCTU',
    types: [
      { ordre: 1, labelAr: 'منصبة' },
      { ordre: 2, labelAr: 'غير منصبة' },
    ],
  },
  {
    ordre: 45,
    groupeOrdre: 6,
    domaineAr: 'حالة السلالم والأدراج',
    macroType: 'gravats_construction',
    suggestedEpic: 'COMMUNES',
    types: [
      { ordre: 1, labelAr: 'مهترئة' },
      { ordre: 2, labelAr: 'نقص في الغسل' },
    ],
  },
  {
    ordre: 46,
    groupeOrdre: 8,
    domaineAr: 'قوارب الصيد',
    macroType: 'decharge_sauvage',
    suggestedEpic: 'COMMUNES',
    types: [{ ordre: 1, labelAr: 'وجود قوارب صيد' }],
  },
  {
    ordre: 47,
    groupeOrdre: 9,
    domaineAr: 'إنهيار صخري',
    macroType: 'gravats_construction',
    suggestedEpic: 'DTP',
    types: [{ ordre: 1, labelAr: 'إنهيار صخري' }],
  },
  {
    ordre: 48,
    groupeOrdre: 9,
    domaineAr: 'زحف الرمال',
    macroType: 'gravats_construction',
    suggestedEpic: 'DTP',
    types: [{ ordre: 1, labelAr: 'زحف الرمال' }],
  },
  {
    ordre: 49,
    groupeOrdre: 9,
    domaineAr: 'إنجراف التربة',
    macroType: 'gravats_construction',
    suggestedEpic: 'DTP',
    types: [{ ordre: 1, labelAr: 'إنجراف التربة' }],
  },
  {
    ordre: 50,
    groupeOrdre: 2,
    domaineAr: 'الينابيع',
    macroType: 'fuite_eaux_usees',
    suggestedEpic: 'DRE_SEAAL',
    types: [{ ordre: 1, labelAr: 'صب مياه الينابيع' }],
  },
  {
    ordre: 51,
    groupeOrdre: 6,
    domaineAr: 'حالة المصاعد',
    macroType: 'regards_assainissement',
    suggestedEpic: 'COMMUNES',
    types: [
      { ordre: 1, labelAr: 'مصعد مهترئ' },
      { ordre: 2, labelAr: 'مصعد معطل' },
    ],
  },
  {
    ordre: 52,
    groupeOrdre: 7,
    domaineAr: 'الملاعب الجوارية',
    macroType: 'gravats_construction',
    suggestedEpic: 'COMMUNES',
    types: [{ ordre: 1, labelAr: 'ملعب مهترئ' }],
  },
  {
    ordre: 53,
    groupeOrdre: 6,
    domaineAr: 'بيوت قصديرية',
    macroType: 'decharge_sauvage',
    suggestedEpic: 'COMMUNES',
    types: [{ ordre: 1, labelAr: 'وجود بيوت قصديرية' }],
  },
  {
    ordre: 54,
    groupeOrdre: 7,
    domaineAr: 'فضاء التسلية',
    macroType: 'gravats_construction',
    suggestedEpic: 'EMCU',
    types: [{ ordre: 1, labelAr: 'اهتراء العاب الأطفال' }],
  },
  {
    ordre: 55,
    groupeOrdre: 7,
    domaineAr: 'مرشات',
    macroType: 'fuite_eaux_usees',
    suggestedEpic: 'EMCU',
    types: [{ ordre: 1, labelAr: 'مهترئ' }],
  },
  {
    ordre: 56,
    groupeOrdre: 3,
    domaineAr: 'المنحدرات',
    macroType: 'gravats_construction',
    suggestedEpic: 'DTP',
    types: [{ ordre: 1, labelAr: 'نقص في العناية' }],
  },
  {
    ordre: 57,
    groupeOrdre: 1,
    domaineAr: 'سلات المهملات',
    macroType: 'dechets_menagers',
    suggestedEpic: 'NETCOM',
    types: [
      { ordre: 1, labelAr: 'إهتراء' },
      { ordre: 2, labelAr: 'غياب' },
      { ordre: 3, labelAr: 'نقص' },
    ],
  },
  {
    ordre: 58,
    groupeOrdre: 3,
    domaineAr: 'لافتات',
    macroType: 'regards_assainissement',
    suggestedEpic: 'EGCTU',
    types: [
      { ordre: 1, labelAr: 'غياب' },
      { ordre: 2, labelAr: 'كتابة غير واضحة' },
    ],
  },
  {
    ordre: 59,
    groupeOrdre: 7,
    domaineAr: 'مقصورات',
    macroType: 'regards_assainissement',
    suggestedEpic: 'EMCU',
    types: [
      { ordre: 1, labelAr: 'الحماية المدنية' },
      { ordre: 2, labelAr: 'الشرطة' },
      { ordre: 3, labelAr: 'المتصرف' },
      { ordre: 4, labelAr: 'الدرك الوطني' },
      { ordre: 5, labelAr: 'مرحاض' },
    ],
  },
  {
    ordre: 60,
    groupeOrdre: 7,
    domaineAr: 'مداخل',
    macroType: 'gravats_construction',
    suggestedEpic: 'EMCU',
    types: [{ ordre: 1, labelAr: 'مهترئ' }],
  },
  {
    ordre: 61,
    groupeOrdre: 3,
    domaineAr: 'ممهلات',
    macroType: 'gravats_construction',
    suggestedEpic: 'EGCTU',
    types: [
      { ordre: 1, labelAr: 'مهترئ' },
      { ordre: 2, labelAr: 'غير مطابق للمعايير' },
      { ordre: 3, labelAr: 'غياب الإشارات العمودية والأفقية' },
    ],
  },
  {
    ordre: 62,
    groupeOrdre: 7,
    domaineAr: 'وضعية القبور',
    macroType: 'gravats_construction',
    suggestedEpic: 'COMMUNES',
    types: [{ ordre: 1, labelAr: 'قبر محطم' }],
  },
  {
    ordre: 63,
    groupeOrdre: 2,
    domaineAr: 'خزان المياه',
    macroType: 'fuite_eaux_usees',
    suggestedEpic: 'DRE_SEAAL',
    types: [
      { ordre: 1, labelAr: 'غياب' },
      { ordre: 2, labelAr: 'مهترئ' },
    ],
  },
  {
    ordre: 64,
    groupeOrdre: 7,
    domaineAr: 'المنصة الإسمنتية',
    macroType: 'gravats_construction',
    suggestedEpic: 'EMCU',
    types: [{ ordre: 1, labelAr: 'عام' }],
  },
  {
    ordre: 65,
    groupeOrdre: 7,
    domaineAr: 'دورات المياه',
    macroType: 'fuite_eaux_usees',
    suggestedEpic: 'EMCU',
    types: [{ ordre: 1, labelAr: 'مهترئة' }],
  },
  {
    ordre: 66,
    groupeOrdre: 7,
    domaineAr: 'خزانة طفاية الحرائق',
    macroType: 'regards_assainissement',
    suggestedEpic: 'EMCU',
    types: [{ ordre: 1, labelAr: 'مهترئة' }],
  },
  {
    ordre: 67,
    groupeOrdre: 6,
    domaineAr: 'أقبية',
    macroType: 'regards_assainissement',
    suggestedEpic: 'HUPE',
    types: [
      { ordre: 1, labelAr: 'مهترئ' },
      { ordre: 2, labelAr: 'غياب الغطاء' },
    ],
  },
  {
    ordre: 68,
    groupeOrdre: 7,
    domaineAr: 'ساحات عمومية',
    macroType: 'dechets_menagers',
    suggestedEpic: 'EMCU',
    types: [{ ordre: 1, labelAr: 'نقص في غسل الساحات' }],
  },
  {
    ordre: 69,
    groupeOrdre: 7,
    domaineAr: 'نقص في الغسل',
    macroType: 'dechets_menagers',
    suggestedEpic: 'EMCU',
    types: [{ ordre: 1, labelAr: 'عام' }],
  },
  {
    ordre: 70,
    groupeOrdre: 7,
    domaineAr: 'نصب تذكاري مهترئ',
    macroType: 'gravats_construction',
    suggestedEpic: 'EMCU',
    types: [{ ordre: 1, labelAr: 'عام' }],
  },
];

const DEFAULT_TAXONOMY_BY_MACRO: Record<
  AnomalyTypeId,
  {
    groupeOrdre: number;
    domaineOrdre: number;
    domaineAr: string;
    subTypeOrdre: number;
    subTypeAr: string;
  }
> = {
  dechets_menagers: {
    groupeOrdre: 1,
    domaineOrdre: 1,
    domaineAr: 'نفايات منزلية',
    subTypeOrdre: 2,
    subTypeAr: 'تأخر في رفع النفايات',
  },
  decharge_sauvage: {
    groupeOrdre: 1,
    domaineOrdre: 3,
    domaineAr: 'نفايات مختلطة',
    subTypeOrdre: 1,
    subTypeAr: 'مفرغة عشوائية',
  },
  regards_assainissement: {
    groupeOrdre: 2,
    domaineOrdre: 9,
    domaineAr: 'أغطية قنوات الصرف الصحي',
    subTypeOrdre: 1,
    subTypeAr: 'غياب الغطاء',
  },
  gravats_construction: {
    groupeOrdre: 1,
    domaineOrdre: 2,
    domaineAr: 'النفايات الصلبة',
    subTypeOrdre: 1,
    subTypeAr: 'مفرغة عشوائية',
  },
  fuite_eaux_usees: {
    groupeOrdre: 2,
    domaineOrdre: 11,
    domaineAr: 'تسرب مياه الصرف الصحي',
    subTypeOrdre: 1,
    subTypeAr: 'مجمع مياه الصرف الصحي',
  },
};

export function getDefaultTaxonomyForMacro(macroType: AnomalyTypeId) {
  const configured = DEFAULT_TAXONOMY_BY_MACRO[macroType];
  if (configured) return configured;
  const fallbackDomain =
    ANOMALY_DOMAINS.find((domain) => domain.macroType === macroType) ??
    ANOMALY_DOMAINS[0];
  return {
    groupeOrdre: fallbackDomain.groupeOrdre,
    domaineOrdre: fallbackDomain.ordre,
    domaineAr: fallbackDomain.domaineAr,
    subTypeOrdre: fallbackDomain.types[0]?.ordre ?? 1,
    subTypeAr: fallbackDomain.types[0]?.labelAr ?? fallbackDomain.domaineAr,
  };
}

const EXTRANET_CIRCS = new Set<CirconscriptionId>([
  'zeralda',
  'sidi_abdallah',
  'cheraga',
  'draria',
  'birtouta',
  'baraki',
  'dar_el_beida',
  'rouiba',
]);

export function resolveEpicForDomainAndCirc(
  suggestedEpic: EpicCode,
  circonscription: CirconscriptionId
): EpicCode {
  if (suggestedEpic === 'NETCOM' || suggestedEpic === 'EXTRANET') {
    return EXTRANET_CIRCS.has(circonscription) ? 'EXTRANET' : 'NETCOM';
  }
  return suggestedEpic;
}

const URGENT_DOMAIN_ORDRES = new Set<number>([
  8, 9, 10, 11, 12, 18, 22, 25, 33, 34, 36, 37, 39, 40, 47, 48, 49, 51, 63, 66,
]);

const MODERATE_DOMAIN_ORDRES = new Set<number>([
  2, 3, 7, 13, 16, 17, 23, 26, 27, 28, 30, 31, 32, 41, 43, 45, 46, 50, 53, 56,
  61, 65, 67,
]);

const LOW_DOMAIN_ORDRES = new Set<number>([
  1, 4, 5, 6, 14, 15, 19, 20, 21, 24, 29, 35, 38, 42, 44, 52, 54, 55, 57, 58, 59,
  60, 62, 64, 68, 69, 70,
]);

export function getSuggestedPriorityForDomain(
  groupeOrdre: number,
  macroType: AnomalyTypeId,
  domaineOrdre?: number
): AnomalyPriority {
  if (domaineOrdre !== undefined) {
    if (URGENT_DOMAIN_ORDRES.has(domaineOrdre)) return 'critique';
    if (MODERATE_DOMAIN_ORDRES.has(domaineOrdre)) return 'haute';
    if (LOW_DOMAIN_ORDRES.has(domaineOrdre)) return 'normale';
  }
  if (
    groupeOrdre === 9 ||
    groupeOrdre === 4 ||
    macroType === 'fuite_eaux_usees' ||
    macroType === 'regards_assainissement'
  ) {
    return 'critique';
  }
  if (
    groupeOrdre === 6 ||
    groupeOrdre === 8 ||
    macroType === 'decharge_sauvage' ||
    macroType === 'gravats_construction'
  ) {
    return 'haute';
  }
  return 'normale';
}

export function resolveAnomalyPriority(item: AnomalyRecord): AnomalyPriority {
  if (item.priority) return item.priority;
  const tax = getDefaultTaxonomyForMacro(item.type);
  const matchedDomain =
    item.domaineOrdre !== undefined
      ? ANOMALY_DOMAINS.find((d) => d.ordre === item.domaineOrdre)
      : item.domaineAr
      ? ANOMALY_DOMAINS.find((d) => d.domaineAr === item.domaineAr)
      : undefined;
  return getSuggestedPriorityForDomain(
    matchedDomain?.groupeOrdre ?? item.groupeOrdre ?? tax.groupeOrdre,
    matchedDomain?.macroType ?? item.type,
    matchedDomain?.ordre ?? item.domaineOrdre ?? tax.domaineOrdre
  );
}
