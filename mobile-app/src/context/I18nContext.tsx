import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { I18nManager } from 'react-native';

export type AppLang = 'fr' | 'ar';

const LANG_KEY = 'wilaya_mobile_lang_v1';

const DICTIONARY = {
  fr: {
    appTitle: "Env Réseaux · Wilaya d'Alger",
    appSubtitle: 'Cellule Technique de Numérisation · Terrain Scooter',
    loginTitle: 'Accès Sécurisé · Wilaya 16',
    loginSubtitle: 'Inspecteurs Scooters, Chefs de Section & Administration',
    serverUrlLabel: 'Adresse du serveur API',
    serverUrlPlaceholder: 'https://votre-serveur-wilaya.example',
    testServer: 'Tester',
    serverOk: 'Serveur joignable ✓',
    serverFail: 'Serveur injoignable',
    username: 'Identifiant',
    password: 'Mot de passe',
    signIn: 'Accéder à mon espace terrain',
    loading: 'Chargement…',
    logout: 'Déconnexion',
    mustChangePwdTitle: 'Changement de mot de passe obligatoire',
    mustChangePwdDesc:
      'Pour votre sécurité, veuillez remplacer votre mot de passe temporaire avant d’accéder à l’application.',
    currentPassword: 'Mot de passe actuel',
    newPassword: 'Nouveau mot de passe',
    confirmPassword: 'Confirmer le nouveau mot de passe',
    savePassword: 'Valider le nouveau mot de passe',
    tabTodo: 'Missions',
    tabPerimeter: 'Secteur',
    tabMap: 'Carte',
    tabProfile: 'Profil',
    tabMyDone: 'Mes dossiers',
    reportNew: 'Signaler',
    online: 'En ligne',
    offline: 'Hors ligne',
    syncNow: 'Synchroniser',
    offlineQueueTitle: 'Dossiers gardés sur téléphone',
    gpsLocating: 'Recherche GPS…',
    gpsActive: 'GPS actif',
    sortNearest: 'Plus proche',
    sortPriority: 'Urgent d’abord',
    scooterGuideTitle: 'Aide rapide (3 étapes)',
    scooterXlMode: 'Mode Soleil / Gros Boutons',
    scooterXlDesc: 'Texte plus grand et boutons larges pour lire dehors',
    themeLight: 'Passer en mode jour',
    themeDark: 'Passer en mode nuit',
    directions: 'Y aller',
    captureInterception: 'Photo sur place',
    treatDirectly: 'Clôturer',
    photoBefore: 'Photo AVANT',
    photoAfter: 'Photo APRÈS',
    myPosition: 'Ma position GPS',
    terrainCapture: 'Constat terrain',
    socialCapture: 'Réseaux sociaux',
    statusUntreated: 'Non traitée',
    statusInProgress: 'En cours',
    statusTreated: 'Traitée',
    valPending: 'En attente',
    valValid: 'Validée',
    valRejected: 'Rejetée',
    valNa: 'N/A',
    close: 'Fermer',
    save: 'Enregistrer',
    cancel: 'Annuler',
    allClear: 'Aucune intervention urgente en attente.',
    noAnomalies: 'Aucune anomalie dans votre périmètre pour ce filtre.',
    loginBrand: "Environnement · Wilaya d'Alger",
    loginRepublic: 'République Algérienne Démocratique et Populaire',
    loginAgency: "Wilaya d'Alger · Direction de l'Environnement",
    loginHeroTitle: "Pilotage environnemental de la Wilaya d'Alger.",
    loginStatCirconscriptions: 'Circonscriptions',
    loginStatCommunes: 'Communes',
    loginStatOrganismes: 'EPIC & directions',
    loginLangAria: 'Changer la langue : Français / العربية',
    loginUsernamePlaceholder: 'Votre identifiant',
    loginPasswordPlaceholder: 'Votre mot de passe',
    loginShowPassword: 'Afficher le mot de passe',
    loginHidePassword: 'Masquer le mot de passe',
    loginSubmitting: 'Connexion en cours…',
    loginForgotPassword: 'Mot de passe oublié ?',
    loginForgotHint:
      'Contactez votre chef de section ou l’administrateur pour réinitialiser votre accès.',
    loginErrorMissingFields: 'Veuillez saisir votre identifiant et mot de passe.',
    loginErrorInvalid: 'Identifiant ou mot de passe incorrect.',
    loginErrorNetwork:
      'Impossible de joindre le serveur. Vérifiez votre connexion réseau et réessayez.',
    loginErrorServer:
      'Le serveur est temporairement indisponible. Réessayez dans quelques instants.',
    loginErrorLockedPrefix: 'Trop de tentatives. Réessayez dans',
    loginErrorRateLimited: 'Trop de requêtes. Patientez avant de réessayer.',
    loginErrorGeneric: 'Échec de connexion au serveur.',
    loginSecurityNote:
      'Session signée · Blocage temporaire après 5 essais · Accès par périmètre.',
    biometricUnlockBtn: 'Déverrouiller par biométrie',
    biometricUnlockFaceBtn: 'Déverrouiller avec Face ID',
    biometricUnlockFingerprintBtn: 'Déverrouiller par empreinte',
    biometricEnableLabel: 'Activer le déverrouillage rapide (empreinte / Face ID)',
    biometricPrompt: 'Déverrouiller votre session Env Réseaux',
    biometricFallback: 'Mot de passe',
    biometricFailed: 'Authentification biométrique annulée ou non reconnue.',
  },
  ar: {
    appTitle: 'Env Réseaux · ولاية الجزائر',
    appSubtitle: 'الخلية التقنية للرقمنة · تطبيق الدراجات الميداني',
    loginTitle: 'دخول مؤمّن · ولاية الجزائر 16',
    loginSubtitle: 'مفتشو الدراجات، رؤساء الأقسام والإدارة',
    serverUrlLabel: 'عنوان خادم المنصة (API)',
    serverUrlPlaceholder: 'https://votre-serveur-wilaya.example',
    testServer: 'فحص',
    serverOk: 'الخادم متصل ✓',
    serverFail: 'تعذر الوصول للخادم',
    username: 'اسم المستخدم',
    password: 'كلمة المرور',
    signIn: 'الدخول إلى الفضاء الميداني',
    loading: 'جارٍ التحميل…',
    logout: 'تسجيل الخروج',
    mustChangePwdTitle: 'تغيير كلمة المرور إجباري',
    mustChangePwdDesc:
      'لحمايتك، يرجى استبدال كلمة المرور المؤقتة قبل الولوج إلى التطبيق.',
    currentPassword: 'كلمة المرور الحالية',
    newPassword: 'كلمة المرور الجديدة',
    confirmPassword: 'تأكيد كلمة المرور الجديدة',
    savePassword: 'تأكيد كلمة المرور الجديدة',
    tabTodo: 'المهام',
    tabPerimeter: 'القطاع',
    tabMap: 'الخريطة',
    tabProfile: 'حسابي',
    tabMyDone: 'منجزاتي',
    reportNew: 'تبليغ',
    online: 'متصل',
    offline: 'غير متصل',
    syncNow: 'مزامنة الآن',
    offlineQueueTitle: 'ملفات محفوظة على الهاتف',
    gpsLocating: 'تحديد الموقع…',
    gpsActive: 'GPS نشط',
    sortNearest: 'الأقرب لي',
    sortPriority: 'الأكثر استعجالاً',
    scooterGuideTitle: 'دليل الاستعمال (3 خطوات)',
    scooterXlMode: 'وضع الشمس / أزرار كبيرة',
    scooterXlDesc: 'خط أكبر وأزرار واضحة للقراءة تحت الشمس',
    themeLight: 'التبديل إلى الوضع النهاري',
    themeDark: 'التبديل إلى الوضع الليلي',
    directions: 'المسار',
    captureInterception: 'صورة في الميدان',
    treatDirectly: 'إنهاء المعالجة',
    photoBefore: 'صورة قبل',
    photoAfter: 'صورة بعد',
    myPosition: 'موقعي GPS',
    terrainCapture: 'معاينة ميدانية',
    socialCapture: 'شبكات التواصل',
    statusUntreated: 'غير معالجة',
    statusInProgress: 'قيد المعالجة',
    statusTreated: 'معالجة',
    valPending: 'قيد المراجعة',
    valValid: 'معتمدة',
    valRejected: 'مرفوضة',
    valNa: 'غير معني',
    close: 'إغلاق',
    save: 'حفظ',
    cancel: 'إلغاء',
    allClear: 'لا توجد تدخلات عاجلة معلقة.',
    noAnomalies: 'لا توجد نقاط مسجلة في قطاعك لهذا التصنيف.',
    loginBrand: 'البيئة · ولاية الجزائر',
    loginRepublic: 'الجمهورية الجزائرية الديمقراطية الشعبية',
    loginAgency: 'ولاية الجزائر · مديرية البيئة',
    loginHeroTitle: 'القيادة البيئية لولاية الجزائر.',
    loginStatCirconscriptions: 'مقاطعات إدارية',
    loginStatCommunes: 'بلدية',
    loginStatOrganismes: 'مؤسسات ومديريات',
    loginLangAria: 'تغيير اللغة: العربية / Français',
    loginUsernamePlaceholder: 'اسم المستخدم الخاص بك',
    loginPasswordPlaceholder: 'كلمة المرور الخاصة بك',
    loginShowPassword: 'إظهار كلمة المرور',
    loginHidePassword: 'إخفاء كلمة المرور',
    loginSubmitting: 'جارٍ تسجيل الدخول…',
    loginForgotPassword: 'هل نسيت كلمة المرور؟',
    loginForgotHint:
      'يرجى التواصل مع رئيس القسم أو مدير النظام لإعادة تعيين كلمة المرور.',
    loginErrorMissingFields: 'يرجى إدخال اسم المستخدم وكلمة المرور.',
    loginErrorInvalid: 'اسم المستخدم أو كلمة المرور غير صحيحة.',
    loginErrorNetwork:
      'تعذر الاتصال بالخادم. تحقق من شبكة الإنترنت ثم أعد المحاولة.',
    loginErrorServer:
      'الخادم غير متاح حالياً. يرجى إعادة المحاولة بعد قليل.',
    loginErrorLockedPrefix: 'عدد محاولات كبير. أعد المحاولة بعد',
    loginErrorRateLimited: 'طلبات كثيرة جداً. يرجى الانتظار ثم إعادة المحاولة.',
    loginErrorGeneric: 'تعذر تسجيل الدخول.',
    loginSecurityNote:
      'جلسة موقّعة · حظر مؤقت بعد 5 محاولات · صلاحيات حسب القطاع.',
    biometricUnlockBtn: 'الدخول بالبصمة / الوجه',
    biometricUnlockFaceBtn: 'الدخول عبر Face ID',
    biometricUnlockFingerprintBtn: 'الدخول بالبصمة',
    biometricEnableLabel: 'تفعيل الفتح السريع بالبصمة أو الوجه',
    biometricPrompt: 'فتح جلسة Env Réseaux',
    biometricFallback: 'كلمة المرور',
    biometricFailed: 'تم إلغاء التحقق البيومتري أو لم يتم التعرف عليه.',
  },
} as const;

export type TranslationKey = keyof typeof DICTIONARY.fr;

interface I18nContextValue {
  lang: AppLang;
  isAr: boolean;
  setLang: (lang: AppLang) => void;
  toggleLang: () => void;
  t: (key: TranslationKey) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<AppLang>('fr');

  useEffect(() => {
    void AsyncStorage.getItem(LANG_KEY).then((stored) => {
      if (stored === 'ar' || stored === 'fr') {
        setLangState(stored);
        if (I18nManager.isRTL !== (stored === 'ar')) {
          I18nManager.allowRTL(true);
          I18nManager.forceRTL(stored === 'ar');
        }
      }
    });
  }, []);

  const setLang = useCallback((next: AppLang) => {
    setLangState(next);
    void AsyncStorage.setItem(LANG_KEY, next);
    const shouldRtl = next === 'ar';
    I18nManager.allowRTL(true);
    if (I18nManager.isRTL !== shouldRtl) {
      I18nManager.forceRTL(shouldRtl);
    }
  }, []);

  const toggleLang = useCallback(() => {
    setLang(lang === 'fr' ? 'ar' : 'fr');
  }, [lang, setLang]);

  const t = useCallback(
    (key: TranslationKey) => DICTIONARY[lang][key] ?? DICTIONARY.fr[key],
    [lang]
  );

  return (
    <I18nContext.Provider
      value={{
        lang,
        isAr: lang === 'ar',
        setLang,
        toggleLang,
        t,
      }}
    >
      {children}
    </I18nContext.Provider>
  );
};

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider');
  return ctx;
}
