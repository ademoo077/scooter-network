import React, { createContext, useContext, useEffect, useState } from 'react';
import { AnomalyStatus, ValidationStatus } from './types/anomaly';

export type AppLang = 'fr' | 'ar';

const STORAGE_KEY = 'wilaya_lang_v1';

const DICTIONARY = {
  fr: {
    appTitle: "Env Réseaux · Wilaya d'Alger",
    appSubtitle: 'Cellule Technique de Numérisation · Contrôle & Synthèse',
    logout: 'Déconnexion',
    themeLight: 'Passer en mode clair',
    themeDark: 'Passer en mode sombre',
    online: 'En ligne',
    offline: 'Hors ligne',
    installApp: "Installer l'app",
    syncPending: 'En attente de sync',
    syncNow: 'Synchroniser',
    loginTitle: 'Accès Sécurisé · Wilaya 16',
    loginSubtitle: 'Inspecteurs Scooters, Chefs de Section & Administration',
    username: 'Identifiant',
    password: 'Mot de passe',
    signIn: 'Se connecter',
    firstSetupTitle: 'Initialisation Administrateur (1er démarrage)',
    firstSetupSubtitle:
      'Aucun compte administrateur actif. Définissez le compte initial pour sécuriser la plateforme.',
    fullName: 'Nom complet',
    seedDemoLabel:
      'Initialiser les 2 sections, 2 chefs de section et 6 scooters (14 CA / 57 communes)',
    createAdminBtn: 'Créer le compte administrateur',
    mustChangePwdTitle: 'Changement de mot de passe obligatoire',
    mustChangePwdDesc:
      'Pour votre sécurité, veuillez remplacer votre mot de passe temporaire avant d’accéder à la plateforme.',
    currentPassword: 'Mot de passe actuel',
    newPassword: 'Nouveau mot de passe',
    confirmPassword: 'Confirmer le nouveau mot de passe',
    savePassword: 'Valider le nouveau mot de passe',
    tabReport: 'Synthèse A4/A5',
    tabSatellite: 'Carte satellite',
    tabRegistry: 'Registre',
    tabSocial: 'Réseaux Sociaux',
    tabEpic: 'Suivi EPIC',
    tabChef: 'Supervision Section',
    tabExpert: 'Nav Expert',
    tabAdmin: 'Administration',
    tabPerimeter: 'Secteur',
    tabTodo: 'Missions',
    tabMyDone: 'Mes dossiers',
    tabMap: 'Carte',
    tabProfile: 'Profil',
    reportNew: '+ Signaler',
    quickReport: 'Photo',
    startIntervention: 'Démarrer',
    captureInterception: 'Photo sur place',
    treatDirectly: 'Clôturer',
    convertToSignalement: 'Valider la photo AVANT + position',
    readyToTreat: 'Prêt à clôturer',
    closeWithPhoto: 'Clôturer',
    directions: 'Y aller',
    sortNearest: 'Plus proche',
    sortPriority: 'Urgent d’abord',
    gpsLocating: 'Recherche GPS…',
    gpsActive: 'GPS prêt',
    offlineQueueTitle: 'Dossiers gardés sur téléphone',
    pwaInstallTitle: 'Installer sur téléphone',
    pwaInstalled: 'Installée sur ce téléphone',
    modeMobileScooter: 'App Mobile Scooter',
    backToAdmin: 'Retour Pilotage',
    scooterGuideTitle: 'Aide rapide (3 étapes)',
    scooterXlMode: 'Mode Soleil / Gros Boutons',
    scooterXlDesc: 'Texte plus grand et boutons larges pour lire dehors',
    terrainCapture: 'Constat terrain',
    socialCapture: 'Réseaux sociaux',
    allClear: 'Aucune intervention urgente en attente.',
    statusUntreated: 'Non traitée',
    statusInProgress: 'En cours',
    statusTreated: 'Traitée',
    valNa: 'N/A',
    valPending: 'En attente',
    valValid: 'Validée',
    valRejected: 'Rejetée',
    originTerrain: 'Terrain',
    originSocial: 'Réseaux sociaux',
    today: "Aujourd'hui",
    reportNature: 'Nature',
    natureAll: 'Toutes',
    natureSignalement: 'Signalement',
    natureInterception: 'Interception',
    anomalyDomain: 'Domaine d’anomalie',
    anomalyType: 'Type',
    role: 'Rôle',
    roleAdmin: 'Administrateur',
    roleScooter: 'Inspecteur Scooter',
    roleChef: 'Chef de Section',
    roleSystem: 'Système',
    treatmentRecorded: 'Traitement enregistré',
    treatedBy: 'Traité par',
    treatedAt: 'Date et heure',
    photoBefore: 'Photo AVANT',
    photoAfter: 'Photo APRÈS',
    myPosition: 'Ma position GPS',
    validate: 'Valider',
    reject: 'Rejeter',
    rejectionReason: 'Motif du rejet',
    close: 'Fermer',
    save: 'Enregistrer',
    cancel: 'Annuler',
    loading: 'Chargement des données…',
    noAnomalies: 'Aucune anomalie dans votre périmètre pour ce filtre.',
    loginBrand: "Environnement · Wilaya d'Alger",
    loginRepublic: 'République Algérienne Démocratique et Populaire',
    loginAgency: "Wilaya d'Alger · Direction de l'Environnement",
    loginHeroTitle: "Pilotage environnemental de la Wilaya d'Alger.",
    loginHeroDesc:
      'Une seule vue pour la synthèse hebdomadaire, la cartographie satellite, le registre opérationnel et la traçabilité des interventions.',
    loginMapRegionCaption: "Baie d'Alger · Couverture territoriale complète",
    loginStatCirconscriptions: 'Circonscriptions',
    loginStatCommunes: 'Communes',
    loginStatOrganismes: 'EPIC & directions',
    loginUsernamePlaceholder: 'Votre identifiant',
    loginPasswordPlaceholder: 'Votre mot de passe',
    loginSetupPasswordPlaceholder: 'Min. 8 caractères (lettre + chiffre)',
    loginShowPassword: 'Afficher le mot de passe',
    loginHidePassword: 'Masquer le mot de passe',
    loginCapsLock: 'Verr. Maj activée',
    loginSubmitting: 'Connexion en cours…',
    loginSubmitBtn: 'Accéder à mon espace de pilotage',
    loginSetupSubmitBtn: 'Créer le compte administrateur',
    loginForgotPassword: 'Mot de passe oublié ?',
    loginForgotHint:
      'Contactez votre chef de section ou l’administrateur pour réinitialiser votre accès.',
    loginErrorUsernameMin: "L'identifiant doit contenir au moins 3 caractères.",
    loginErrorFullNameMin: 'Veuillez saisir votre nom complet (min. 2 caractères).',
    loginErrorPasswordRequired: 'Veuillez saisir votre mot de passe.',
    loginErrorPasswordPolicy:
      'Minimum 8 caractères dont au moins une lettre et un chiffre.',
    loginErrorInvalid: 'Identifiant ou mot de passe incorrect.',
    loginErrorOffline:
      'Aucune connexion réseau détectée. Vérifiez votre accès internet puis réessayez.',
    loginErrorNetwork:
      'Impossible de joindre le serveur ou le proxy HTTPS. Vérifiez votre connexion et réessayez.',
    loginErrorServer:
      'Le serveur est temporairement indisponible. Veuillez réessayer dans quelques instants.',
    loginErrorLockedPrefix: 'Trop de tentatives. Réessayez dans',
    loginErrorRateLimited: 'Trop de requêtes. Veuillez patienter avant de réessayer.',
    loginErrorCsrf:
      'Origine de la requête refusée. Rechargez la page puis réessayez.',
    loginErrorSpam:
      'Soumission automatisée bloquée. Patientez une seconde puis réessayez.',
    loginErrorGeneric: 'Erreur de connexion au serveur.',
    loginSecurityNote:
      'Cookie HttpOnly signé · Blocage temporaire après 5 essais · Périmètre par circonscription et commune.',
    loginSetupDemoHint:
      'Génère les comptes de démarrage et affiche leurs mots de passe temporaires une seule fois après création.',
    loginFooterLegalLabel: 'Informations légales',
    loginPrivacy: 'Politique de confidentialité',
    loginTerms: 'Conditions générales',
    loginCookies: 'Gérer les cookies',
    loginLangAria: 'Changer la langue : Français / العربية',
  },
  ar: {
    appTitle: 'Env Réseaux · ولاية الجزائر',
    appSubtitle: 'الخلية التقنية للرقمنة · المراقبة والحوصلة',
    logout: 'تسجيل الخروج',
    themeLight: 'التبديل إلى الوضع الفاتح',
    themeDark: 'التبديل إلى الوضع الداكن',
    online: 'متصل',
    offline: 'غير متصل',
    installApp: 'تثبيت التطبيق',
    syncPending: 'قيد المزامنة',
    syncNow: 'مزامنة الآن',
    loginTitle: 'ولوج مؤمّن · ولاية الجزائر 16',
    loginSubtitle: 'مفتشو الدراجات، رؤساء الأقسام والإدارة',
    username: 'اسم المستخدم',
    password: 'كلمة المرور',
    signIn: 'تسجيل الدخول',
    firstSetupTitle: 'إعداد حساب المدير الأول (التشغيل الأول)',
    firstSetupSubtitle:
      'لا يوجد حساب مدير نشط حالياً. يرجى إنشاء الحساب الرئيسي لتأمين المنصة.',
    fullName: 'الاسم الكامل',
    seedDemoLabel:
      'تهيئة قسمين، رئيسي قسمين و6 مفتشين بالدراجات (14 مقاطعة / 57 بلدية)',
    createAdminBtn: 'إنشاء حساب المدير',
    mustChangePwdTitle: 'تغيير كلمة المرور إلزامي',
    mustChangePwdDesc:
      'لأغراض أمنية، يرجى تغيير كلمة المرور المؤقتة قبل استخدام المنصة.',
    currentPassword: 'كلمة المرور الحالية',
    newPassword: 'كلمة المرور الجديدة',
    confirmPassword: 'تأكيد كلمة المرور الجديدة',
    savePassword: 'حفظ كلمة المرور',
    tabReport: 'الحوصلة A4/A5',
    tabSatellite: 'خريطة الأقمار الصناعية',
    tabRegistry: 'السجل',
    tabSocial: 'الشبكات الاجتماعية',
    tabEpic: 'متابعة المؤسسات',
    tabChef: 'إشراف القسم',
    tabExpert: 'شريط الخبراء',
    tabAdmin: 'الإدارة',
    tabPerimeter: 'البلديات',
    tabTodo: 'المهام',
    tabMyDone: 'أعمالي',
    tabMap: 'الخريطة',
    tabProfile: 'حسابي',
    reportNew: '+ تبليغ جديد',
    quickReport: 'صورة',
    startIntervention: 'بدء',
    captureInterception: 'صورة قبل',
    treatDirectly: 'إنهاء',
    convertToSignalement: 'تأكيد الصورة قبل والموقع',
    readyToTreat: 'جاهز للإنهاء',
    closeWithPhoto: 'إنهاء',
    directions: 'اذهب للموقع',
    sortNearest: 'الأقرب إليّ',
    sortPriority: 'الأكثر استعجالاً',
    gpsLocating: 'جاري تحديد الموقع…',
    gpsActive: 'GPS جاهز',
    offlineQueueTitle: 'ملفات محفوظة في الهاتف',
    pwaInstallTitle: 'تثبيت التطبيق على الهاتف',
    pwaInstalled: 'مثبّت على هذا الهاتف',
    modeMobileScooter: 'تطبيق السكوتر المحمول',
    backToAdmin: 'العودة للقيادة',
    scooterGuideTitle: 'كيف أستعمل التطبيق؟',
    scooterXlMode: 'وضع الشمس / أزرار كبيرة',
    scooterXlDesc: 'تكبير الخط والأزرار للرؤية الجيدة في الخارج',
    terrainCapture: 'معاينة ميدانية',
    socialCapture: 'شبكات التواصل',
    allClear: 'لا توجد تدخلات عاجلة في الانتظار.',
    statusUntreated: 'غير معالجة',
    statusInProgress: 'قيد المعالجة',
    statusTreated: 'معالجة',
    valNa: 'غير مطبّق',
    valPending: 'في انتظار المصادقة',
    valValid: 'مصادق عليها',
    valRejected: 'مرفوضة',
    originTerrain: 'معاينة ميدانية',
    originSocial: 'شبكات التواصل',
    today: 'اليوم',
    reportNature: 'الطبيعة',
    natureAll: 'الكل',
    natureSignalement: 'بلاغ',
    natureInterception: 'اعتراض ميداني',
    anomalyDomain: 'مجال الاختلال',
    anomalyType: 'النوع',
    role: 'الدور الوظيفي',
    roleAdmin: 'مدير النظام',
    roleScooter: 'مفتش بالدراجة النارية',
    roleChef: 'رئيس القسم',
    roleSystem: 'النظام',
    treatmentRecorded: 'تم تسجيل المعالجة',
    treatedBy: 'تمّت المعالجة من طرف',
    treatedAt: 'التاريخ والوقت',
    photoBefore: 'صورة قبل',
    photoAfter: 'صورة بعد',
    myPosition: 'موقعي GPS',
    validate: 'مصادقة',
    reject: 'رفض',
    rejectionReason: 'سبب الرفض',
    close: 'إغلاق',
    save: 'حفظ',
    cancel: 'إلغاء',
    loading: 'جارٍ تحميل البيانات…',
    noAnomalies: 'لا توجد أي اختلالات في نطاقك حسب التصفية الحالية.',
    loginBrand: 'البيئة · ولاية الجزائر',
    loginRepublic: 'الجمهورية الجزائرية الديمقراطية الشعبية',
    loginAgency: 'ولاية الجزائر · مديرية البيئة',
    loginHeroTitle: 'القيادة البيئية لولاية الجزائر.',
    loginHeroDesc:
      'منصة موحّدة للحوصلة الأسبوعية، خريطة الأقمار الصناعية، السجل العملياتي وتتبع التدخلات الميدانية.',
    loginMapRegionCaption: 'خليج الجزائر · تغطية شاملة لإقليم الولاية',
    loginStatCirconscriptions: 'مقاطعات إدارية',
    loginStatCommunes: 'بلدية',
    loginStatOrganismes: 'مؤسسات ومديريات',
    loginUsernamePlaceholder: 'اسم المستخدم الخاص بك',
    loginPasswordPlaceholder: 'كلمة المرور الخاصة بك',
    loginSetupPasswordPlaceholder: '8 أحرف على الأقل (حرف + رقم)',
    loginShowPassword: 'إظهار كلمة المرور',
    loginHidePassword: 'إخفاء كلمة المرور',
    loginCapsLock: 'مفتاح الأحرف الكبيرة (Caps Lock) مفعّل',
    loginSubmitting: 'جارٍ تسجيل الدخول…',
    loginSubmitBtn: 'الدخول إلى منصة التسيير',
    loginSetupSubmitBtn: 'إنشاء حساب المدير والبدء',
    loginForgotPassword: 'هل نسيت كلمة المرور؟',
    loginForgotHint:
      'يرجى التواصل مع رئيس القسم أو مدير النظام لإعادة تعيين كلمة المرور.',
    loginErrorUsernameMin: 'يجب أن يحتوي اسم المستخدم على 3 أحرف على الأقل.',
    loginErrorFullNameMin: 'يرجى إدخال الاسم الكامل.',
    loginErrorPasswordRequired: 'يرجى إدخال كلمة المرور.',
    loginErrorPasswordPolicy:
      'يجب أن تتكون كلمة المرور من 8 أحرف على الأقل مع حرف ورقم.',
    loginErrorInvalid: 'اسم المستخدم أو كلمة المرور غير صحيحة.',
    loginErrorOffline:
      'لا يوجد اتصال بالإنترنت. تحقق من الشبكة ثم أعد المحاولة.',
    loginErrorNetwork:
      'تعذر الاتصال بالخادم أو بوسيط HTTPS. تحقق من الشبكة ثم أعد المحاولة.',
    loginErrorServer:
      'الخادم غير متاح حالياً. يرجى إعادة المحاولة بعد قليل.',
    loginErrorLockedPrefix: 'عدد محاولات كبير. أعد المحاولة بعد',
    loginErrorRateLimited: 'طلبات كثيرة جداً. يرجى الانتظار ثم إعادة المحاولة.',
    loginErrorCsrf:
      'تم رفض مصدر الطلب. يرجى تحديث الصفحة ثم إعادة المحاولة.',
    loginErrorSpam:
      'تم حظر إرسال آلي. يرجى الانتظار لحظة ثم إعادة المحاولة.',
    loginErrorGeneric: 'خطأ في الاتصال بالخادم.',
    loginSecurityNote:
      'ملف ارتباط HttpOnly موقّع · حظر مؤقت بعد 5 محاولات · صلاحيات حسب المقاطعة والبلدية.',
    loginSetupDemoHint:
      'ينشئ الحسابات الأولية ويعرض كلمات المرور المؤقتة مرة واحدة فقط بعد الإنشاء.',
    loginFooterLegalLabel: 'معلومات قانونية',
    loginPrivacy: 'سياسة الخصوصية',
    loginTerms: 'الشروط العامة',
    loginCookies: 'ملفات تعريف الارتباط',
    loginLangAria: 'تغيير اللغة: العربية / Français',
  },
} as const;

export type I18nKey = keyof typeof DICTIONARY.fr;

interface I18nContextValue {
  lang: AppLang;
  dir: 'ltr' | 'rtl';
  setLang: (next: AppLang) => void;
  toggleLang: () => void;
  t: (key: I18nKey) => string;
  formatStatus: (status: AnomalyStatus) => string;
  formatValidation: (status?: string) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [lang, setLangState] = useState<AppLang>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved === 'ar' ? 'ar' : 'fr';
    } catch {
      return 'fr';
    }
  });

  const dir: 'ltr' | 'rtl' = lang === 'ar' ? 'rtl' : 'ltr';

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      // ignore storage failure
    }
  }, [lang, dir]);

  const setLang = (next: AppLang) => setLangState(next);
  const toggleLang = () => setLangState((prev) => (prev === 'fr' ? 'ar' : 'fr'));
  const t = (key: I18nKey) => DICTIONARY[lang][key] ?? DICTIONARY.fr[key];

  const formatStatus = (status: AnomalyStatus) => {
    if (status === 'treated') return t('statusTreated');
    if (status === 'in_progress') return t('statusInProgress');
    return t('statusUntreated');
  };

  const formatValidation = (status?: string) => {
    switch (status as ValidationStatus) {
      case 'valide':
        return t('valValid');
      case 'rejete':
        return t('valRejected');
      case 'en_attente':
        return t('valPending');
      default:
        return t('valNa');
    }
  };

  return (
    <I18nContext.Provider
      value={{ lang, dir, setLang, toggleLang, t, formatStatus, formatValidation }}
    >
      {children}
    </I18nContext.Provider>
  );
};

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useI18n must be used inside I18nProvider');
  }
  return ctx;
}
