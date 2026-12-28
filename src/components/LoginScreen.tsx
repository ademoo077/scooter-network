import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Cookie,
  Eye,
  EyeOff,
  FileText,
  Globe,
  Info,
  Loader2,
  Lock,
  Mail,
  MapPin,
  Moon,
  Phone,
  Radio,
  ShieldCheck,
  Sun,
  User,
  Wrench,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { CIRCONSCRIPTIONS, EPICS } from '../data/anomaliesData';
import { useI18n } from '../i18n';
import type { LoginPageBannerLevel, LoginPageConfig } from '../types/anomaly';
import { api, ApiError } from '../utils/api';
import { trackAnalyticsEvent } from '../utils/consentAndAnalytics';
import {
  DEFAULT_LOGIN_PAGE_CONFIG,
  isSafeLoginImageUrl,
  normalizeLoginPageConfig,
} from '../utils/loginPageConfig';
import algiersBackdropImg from '../assets/images/algiers_bay_twilight_1797889114340.jpg';
import algiersSatelliteDayImg from '../assets/images/algiers_satellite_day_1797895173309.jpg';
import algiersSatelliteNightImg from '../assets/images/algiers_satellite_night_1797895174757.jpg';
import { PWAInstallButton } from './PWAInstallButton';
import { WilayaLogo } from './WilayaLogo';
import { Button } from './ui';

const TOTAL_COMMUNES = CIRCONSCRIPTIONS.reduce(
  (sum, c) => sum + c.communes.length,
  0
);

function formatCountdown(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function extractRetryAfterSec(err: ApiError): number {
  const details = err.details as { retryAfterSec?: unknown } | undefined;
  if (
    details &&
    typeof details.retryAfterSec === 'number' &&
    Number.isFinite(details.retryAfterSec) &&
    details.retryAfterSec > 0
  ) {
    return Math.ceil(details.retryAfterSec);
  }
  const minMatch = err.message.match(/(\d+)\s*min/i);
  if (minMatch) {
    return Number(minMatch[1]) * 60;
  }
  return 15 * 60;
}

function pickLocalized(
  lang: 'fr' | 'ar',
  fr: string | undefined,
  ar: string | undefined,
  fallback: string
): string {
  const chosen = lang === 'ar' ? ar?.trim() || fr?.trim() : fr?.trim() || ar?.trim();
  return chosen || fallback;
}

function getBannerStyles(level: LoginPageBannerLevel, isDarkPreview?: boolean) {
  if (isDarkPreview === false) {
    switch (level) {
      case 'warning':
        return {
          box: 'border-amber-300 bg-amber-50 text-amber-950',
          icon: AlertTriangle,
          iconColor: 'text-amber-700',
        };
      case 'urgent':
        return {
          box: 'border-rose-300 bg-rose-50 text-rose-950',
          icon: AlertCircle,
          iconColor: 'text-rose-700',
        };
      case 'success':
        return {
          box: 'border-teal-300 bg-teal-50 text-teal-950',
          icon: CheckCircle2,
          iconColor: 'text-teal-700',
        };
      default:
        return {
          box: 'border-blue-200 bg-blue-50 text-blue-950',
          icon: Info,
          iconColor: 'text-blue-700',
        };
    }
  }
  switch (level) {
    case 'warning':
      return {
        box: 'border-amber/35 bg-amber/12 text-ink',
        icon: AlertTriangle,
        iconColor: 'text-amber',
      };
    case 'urgent':
      return {
        box: 'border-ruby/35 bg-ruby/12 text-ink',
        icon: AlertCircle,
        iconColor: 'text-ruby',
      };
    case 'success':
      return {
        box: 'border-emerald/35 bg-emerald/12 text-ink',
        icon: CheckCircle2,
        iconColor: 'text-emerald',
      };
    default:
      return {
        box: 'border-primary/30 bg-primary/10 text-ink',
        icon: Info,
        iconColor: 'text-primary',
      };
  }
}

export interface LoginScreenProps {
  onOpenLegal?: (kind: 'privacy' | 'terms') => void;
  onOpenCookieSettings?: () => void;
  darkMode?: boolean;
  onToggleTheme?: () => void;
  onApplyDefaultTheme?: (scheme: 'dark' | 'light') => void;
  /** Optional admin preview props (bypasses API fetch & mutations) */
  previewConfig?: LoginPageConfig;
  previewLang?: 'fr' | 'ar';
  previewNeedsSetup?: boolean;
  previewDarkMode?: boolean;
  previewCompact?: boolean;
  isPreview?: boolean;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  onOpenLegal,
  onOpenCookieSettings,
  darkMode = false,
  onToggleTheme,
  onApplyDefaultTheme,
  previewConfig,
  previewLang,
  previewNeedsSetup,
  previewDarkMode,
  previewCompact = false,
  isPreview = false,
}) => {
  const { needsSetup: authNeedsSetup, login, bootstrapAdmin } = useAuth();
  const { lang: appLang, toggleLang, t } = useI18n();
  const reduce = useReducedMotion();

  const effectiveLang = previewLang ?? appLang;
  const effectiveNeedsSetup =
    previewNeedsSetup !== undefined ? previewNeedsSetup : authNeedsSetup;
  const isAr = effectiveLang === 'ar';
  const isDark = previewDarkMode !== undefined ? previewDarkMode : darkMode;

  const [fetchedConfig, setFetchedConfig] = useState<LoginPageConfig>(
    DEFAULT_LOGIN_PAGE_CONFIG
  );

  useEffect(() => {
    if (previewConfig) return;
    let cancelled = false;
    api
      .getLoginConfig()
      .then((res) => {
        if (cancelled || !res?.loginPageConfig) return;
        const normalized = normalizeLoginPageConfig(res.loginPageConfig);
        setFetchedConfig(normalized);
        if (
          onApplyDefaultTheme &&
          (normalized.defaultColorScheme === 'dark' ||
            normalized.defaultColorScheme === 'light')
        ) {
          try {
            if (!localStorage.getItem('wilaya_theme_v1')) {
              onApplyDefaultTheme(normalized.defaultColorScheme);
            }
          } catch {
            // ignore storage failure
          }
        }
      })
      .catch(() => {
        // Gracefully stay on defaults if offline / unavailable
      });
    return () => {
      cancelled = true;
    };
  }, [previewConfig, onApplyDefaultTheme]);

  const cfg = useMemo(
    () => normalizeLoginPageConfig(previewConfig ?? fetchedConfig),
    [previewConfig, fetchedConfig]
  );

  const [username, setUsername] = useState(effectiveNeedsSetup ? 'admin' : '');
  const [fullName, setFullName] = useState('Administrateur Wilaya');
  const [password, setPassword] = useState('');
  const [seedDemoTeam, setSeedDemoTeam] = useState(true);
  const [website, setWebsite] = useState('');
  const formStartedAtRef = useRef<number>(Date.now());
  const [showPwd, setShowPwd] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [showForgotHelp, setShowForgotHelp] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [bgFailed, setBgFailed] = useState(false);
  const [errorKey, setErrorKey] = useState<
    | null
    | 'invalid'
    | 'offline'
    | 'network'
    | 'server'
    | 'locked'
    | 'rateLimited'
    | 'csrf'
    | 'spam'
    | 'maintenance'
    | 'generic'
  >(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [lockoutSec, setLockoutSec] = useState(0);
  const [fieldErrors, setFieldErrors] = useState<{
    fullName?: string;
    username?: string;
    password?: string;
  }>({});

  useEffect(() => {
    setBgFailed(false);
  }, [cfg.heroBackgroundPreset, cfg.heroCustomImageUrl]);

  const defaultStats = useMemo(
    () => [
      { value: String(CIRCONSCRIPTIONS.length), label: isAr ? 'مقاطعات إدارية' : 'Circonscriptions' },
      { value: String(TOTAL_COMMUNES), label: isAr ? 'بلدية' : 'Communes' },
      { value: String(EPICS.length), label: isAr ? 'مؤسسات ومديريات' : 'EPIC & directions' },
    ],
    [isAr]
  );

  const keyFigures = useMemo(() => {
    return [0, 1, 2]
      .map((idx) => {
        const s = cfg.stats[idx];
        const def = defaultStats[idx];
        if (s && s.enabled === false) return null;
        return {
          value: s?.value?.trim() || def.value,
          label: pickLocalized(effectiveLang, s?.labelFr, s?.labelAr, def.label),
        };
      })
      .filter((x): x is { value: string; label: string } => x !== null);
  }, [cfg.stats, defaultStats, effectiveLang]);

  const heroImageSrc = useMemo(() => {
    switch (cfg.heroBackgroundPreset) {
      case 'algiers_day':
        return algiersSatelliteDayImg;
      case 'algiers_night':
        return algiersSatelliteNightImg;
      case 'gradient_only':
        return '';
      case 'custom':
        return cfg.heroCustomImageUrl && isSafeLoginImageUrl(cfg.heroCustomImageUrl)
          ? cfg.heroCustomImageUrl
          : algiersBackdropImg;
      case 'algiers_twilight':
      default:
        return algiersBackdropImg;
    }
  }, [cfg.heroBackgroundPreset, cfg.heroCustomImageUrl]);

  useEffect(() => {
    formStartedAtRef.current = Date.now();
    if (effectiveNeedsSetup) {
      setUsername((prev) => prev || 'admin');
    }
  }, [effectiveNeedsSetup]);

  useEffect(() => {
    if (lockoutSec <= 0) return;
    const timer = window.setInterval(() => {
      setLockoutSec((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          setErrorKey((curr) => (curr === 'locked' ? null : curr));
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [lockoutSec > 0]);

  const displayedError =
    errorKey === 'locked' && lockoutSec > 0
      ? `${t('loginErrorLockedPrefix')} ${formatCountdown(lockoutSec)}`
      : errorKey === 'maintenance'
        ? errorText ||
          pickLocalized(
            effectiveLang,
            cfg.maintenanceMessageFr,
            cfg.maintenanceMessageAr,
            isAr
              ? 'المنصة في وضع الصيانة مؤقتًا. الدخول متاح للمسؤولين فقط.'
              : 'Plateforme en maintenance. Seuls les administrateurs peuvent se connecter.'
          )
        : errorKey === 'invalid'
          ? t('loginErrorInvalid')
          : errorKey === 'offline'
            ? t('loginErrorOffline')
            : errorKey === 'network'
              ? t('loginErrorNetwork')
              : errorKey === 'server'
                ? t('loginErrorServer')
                : errorKey === 'rateLimited'
                  ? t('loginErrorRateLimited')
                  : errorKey === 'csrf'
                    ? t('loginErrorCsrf')
                    : errorKey === 'spam'
                      ? t('loginErrorSpam')
                      : errorKey === 'generic'
                        ? t('loginErrorGeneric')
                        : errorText;

  const validateFields = (): boolean => {
    const nextErrors: {
      fullName?: string;
      username?: string;
      password?: string;
    } = {};
    const cleanUser = username.trim();
    if (cleanUser.length < 3) {
      nextErrors.username = t('loginErrorUsernameMin');
    }
    if (effectiveNeedsSetup) {
      if (fullName.trim().length < 2) {
        nextErrors.fullName = t('loginErrorFullNameMin');
      }
      if (
        password.length < 8 ||
        !/[A-Za-z]/.test(password) ||
        !/[0-9]/.test(password)
      ) {
        nextErrors.password = t('loginErrorPasswordPolicy');
      }
    } else if (password.length === 0) {
      nextErrors.password = t('loginErrorPasswordRequired');
    }

    setFieldErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isPreview || submitting || lockoutSec > 0) return;
    setErrorKey(null);
    setErrorText(null);
    if (!validateFields()) return;

    trackAnalyticsEvent({
      eventType: 'cta_click',
      path: '/',
      label: effectiveNeedsSetup ? 'bootstrap_admin_submit' : 'login_submit',
    });

    setSubmitting(true);
    try {
      const antiSpam = {
        website,
        formStartedAt: formStartedAtRef.current,
      };
      if (effectiveNeedsSetup) {
        await bootstrapAdmin({
          username: username.trim(),
          fullName: fullName.trim(),
          password,
          seedDemoTeam,
          ...antiSpam,
        });
      } else {
        await login(username.trim(), password, antiSpam);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === 'MAINTENANCE_MODE' || err.status === 503) {
          setErrorText(err.message || null);
          setErrorKey('maintenance');
        } else if (err.code === 'ACCOUNT_LOCKED') {
          setLockoutSec(extractRetryAfterSec(err));
          setErrorKey('locked');
        } else if (err.code === 'RATE_LIMITED' || err.status === 429) {
          setErrorKey('rateLimited');
        } else if (
          err.status === 401 ||
          err.code === 'INVALID_CREDENTIALS' ||
          err.code === 'ACCOUNT_DISABLED'
        ) {
          setErrorKey('invalid');
        } else if (err.code === 'CSRF_ORIGIN_MISMATCH') {
          setErrorKey('csrf');
        } else if (err.code === 'SPAM_DETECTED') {
          setErrorKey('spam');
        } else if (err.code === 'NETWORK_ERROR' || err.status === 0) {
          setErrorKey(
            typeof navigator !== 'undefined' && !navigator.onLine
              ? 'offline'
              : 'network'
          );
        } else if (err.status >= 500) {
          setErrorKey('server');
        } else if (err.message) {
          setErrorText(err.message);
        } else {
          setErrorKey('generic');
        }
      } else if (err instanceof Error) {
        if (/failed to fetch|load failed|networkerror/i.test(err.message)) {
          setErrorKey(
            typeof navigator !== 'undefined' && !navigator.onLine
              ? 'offline'
              : 'network'
          );
        } else {
          setErrorKey('generic');
        }
      } else {
        setErrorKey('generic');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleCapsLockCheck = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!cfg.showCapsLockWarning) return;
    setCapsLockOn(e.getModifierState('CapsLock'));
  };

  const enter = (delay: number) => ({
    initial: reduce || isPreview ? false : { opacity: 0, y: 10 },
    animate: { opacity: 1, y: 0 },
    transition: {
      duration: 0.24,
      delay: reduce || isPreview ? 0 : delay,
      ease: [0.16, 1, 0.3, 1] as const,
    },
  });

  const isCompact = cfg.layoutDensity === 'compact' || previewCompact;

  // Localized copy resolved against i18n fallbacks
  const brandText = pickLocalized(
    effectiveLang,
    cfg.brandFr,
    cfg.brandAr,
    isAr ? 'البيئة · ولاية الجزائر' : "Environnement · Wilaya d'Alger"
  );
  const republicText = pickLocalized(
    effectiveLang,
    cfg.republicFr,
    cfg.republicAr,
    isAr
      ? 'الجمهورية الجزائرية الديمقراطية الشعبية'
      : 'République Algérienne Démocratique et Populaire'
  );
  const agencyText = pickLocalized(
    effectiveLang,
    cfg.agencyFr,
    cfg.agencyAr,
    isAr
      ? 'ولاية الجزائر · مديرية البيئة'
      : "Wilaya d'Alger · Direction de l'Environnement"
  );
  const heroTitleText = pickLocalized(
    effectiveLang,
    cfg.heroTitleFr,
    cfg.heroTitleAr,
    isAr
      ? 'القيادة البيئية لولاية الجزائر.'
      : "Pilotage environnemental de la Wilaya d'Alger."
  );
  const heroDescText = pickLocalized(
    effectiveLang,
    cfg.heroDescFr,
    cfg.heroDescAr,
    t('loginHeroDesc')
  );
  const heroCaptionText = pickLocalized(
    effectiveLang,
    cfg.heroCaptionFr,
    cfg.heroCaptionAr,
    isAr
      ? 'خليج الجزائر · تغطية شاملة لإقليم الولاية'
      : "Baie d'Alger · Couverture territoriale complète"
  );
  const cardTitle = effectiveNeedsSetup
    ? pickLocalized(
        effectiveLang,
        cfg.setupTitleFr,
        cfg.setupTitleAr,
        isAr
          ? 'إعداد حساب المدير الأول (التشغيل الأول)'
          : 'Initialisation Administrateur (1er démarrage)'
      )
    : pickLocalized(
        effectiveLang,
        cfg.titleFr,
        cfg.titleAr,
        isAr ? 'ولوج مؤمّن · ولاية الجزائر 16' : 'Accès Sécurisé · Wilaya 16'
      );
  const cardSubtitle = effectiveNeedsSetup
    ? pickLocalized(
        effectiveLang,
        cfg.setupSubtitleFr,
        cfg.setupSubtitleAr,
        t('firstSetupSubtitle')
      )
    : pickLocalized(
        effectiveLang,
        cfg.subtitleFr,
        cfg.subtitleAr,
        isAr
          ? 'مفتشو الدراجات، رؤساء الأقسام والإدارة'
          : 'Inspecteurs Scooters, Chefs de Section & Administration'
      );
  const submitLabel = effectiveNeedsSetup
    ? pickLocalized(
        effectiveLang,
        cfg.setupSubmitLabelFr,
        cfg.setupSubmitLabelAr,
        isAr ? 'إنشاء حساب المدير' : 'Créer le compte administrateur'
      )
    : pickLocalized(
        effectiveLang,
        cfg.submitLabelFr,
        cfg.submitLabelAr,
        isAr ? 'الدخول إلى منصة التسيير' : 'Accéder à mon espace de pilotage'
      );
  const forgotHintText = pickLocalized(
    effectiveLang,
    cfg.forgotHintFr,
    cfg.forgotHintAr,
    t('loginForgotHint')
  );
  const footerText = pickLocalized(
    effectiveLang,
    cfg.footerTextFr,
    cfg.footerTextAr,
    isAr
      ? 'الخلية التقنية للرقمنة · المراقبة والحوصلة'
      : 'Cellule Technique de Numérisation · Contrôle & Synthèse'
  );
  const bannerTitle = pickLocalized(
    effectiveLang,
    cfg.bannerTitleFr,
    cfg.bannerTitleAr,
    ''
  );
  const bannerMessage = pickLocalized(
    effectiveLang,
    cfg.bannerMessageFr,
    cfg.bannerMessageAr,
    ''
  );
  const maintenanceMsg = pickLocalized(
    effectiveLang,
    cfg.maintenanceMessageFr,
    cfg.maintenanceMessageAr,
    isAr
      ? 'المنصة في وضع الصيانة مؤقتًا. الدخول مقتصر على المسؤولين حاليًا.'
      : 'La plateforme est actuellement en maintenance. Seuls les administrateurs peuvent se connecter.'
  );

  // Explicit preview-safe styling when rendered inside the Admin Console preview box
  const useIsolatedPreviewTheme = previewDarkMode !== undefined;
  const rootBgCls = useIsolatedPreviewTheme
    ? isDark
      ? 'bg-[#0b1728] text-[#eaf2ff]'
      : 'bg-white text-[#0b1b33]'
    : 'bg-surface text-ink';
  const linkCls = useIsolatedPreviewTheme
    ? isDark
      ? 'text-[#7aa7ff]'
      : 'text-[#1d4ed8]'
    : 'text-primary';
  const sidePadCls = isCompact ? 'px-4 sm:px-6 @4xl:px-8' : 'px-5 sm:px-8 @4xl:px-10 @7xl:px-14';
  const heroSteps = [
    { icon: Radio, label: isAr ? 'الرصد' : 'Capter' },
    { icon: MapPin, label: isAr ? 'التدخل' : 'Intervenir' },
    { icon: Check, label: isAr ? 'المعالجة' : 'Traiter' },
  ];
  const headerBtnCls = useIsolatedPreviewTheme
    ? isDark
      ? 'border-[#203451] bg-[#0f2036] text-[#eaf2ff] hover:bg-[#162b45]'
      : 'border-[#e3e9f2] bg-white text-[#0b1b33] hover:bg-[#eef3fa]'
    : 'border-line bg-surface/90 text-ink hover:bg-canvas-soft';
  const mutedTextCls = useIsolatedPreviewTheme
    ? isDark
      ? 'text-[#9badc5]'
      : 'text-[#5b6b82]'
    : 'text-muted';
  const borderLineCls = useIsolatedPreviewTheme
    ? isDark
      ? 'border-[#203451]'
      : 'border-[#e3e9f2]'
    : 'border-line';
  const inkTextCls = useIsolatedPreviewTheme
    ? isDark
      ? 'text-[#eaf2ff]'
      : 'text-[#0b1b33]'
    : 'text-ink';
  const inputClass = useIsolatedPreviewTheme
    ? `w-full ${isCompact ? 'min-h-10 py-2 text-sm' : 'min-h-12 py-2.5 text-sm'} rounded-xl border px-3.5 transition-colors focus:outline-none ${
        isDark
          ? 'border-[#203451] bg-[#0c1a2c] text-[#eaf2ff] placeholder:text-[#7c93b2]'
          : 'border-[#d8e0ec] bg-[#f8fafd] text-[#0b1b33] placeholder:text-[#7a889c]'
      }`
    : `w-full ${isCompact ? 'min-h-10 py-2 text-[15px]' : 'min-h-13 py-2.5 text-base'} rounded-xl border border-line bg-canvas-soft/60 px-4 leading-normal text-ink placeholder:text-muted transition-colors duration-150 focus:border-primary-bright focus:outline-none focus:ring-2 focus:ring-primary-bright/30 focus-visible:border-primary-bright focus-visible:ring-2 focus-visible:ring-primary-bright/35`;

  const bannerStyle = getBannerStyles(
    cfg.bannerLevel,
    useIsolatedPreviewTheme ? isDark : undefined
  );
  const BannerIcon = bannerStyle.icon;

  const isLocked = lockoutSec > 0;
  const hasFooterLinks =
    cfg.showPrivacyLink || cfg.showTermsLink || (cfg.showCookieLink && Boolean(onOpenCookieSettings || isPreview));
  const hasSupportInfo =
    cfg.showSupportContact &&
    (Boolean(cfg.supportPhone.trim()) || Boolean(cfg.supportEmail.trim()));
  const safeHeroEnd = cfg.heroPosition === 'end';

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className={`@container relative isolate flex w-full min-w-0 flex-col overflow-x-clip ${
        isPreview
          ? 'min-h-full rounded-xl'
          : 'min-h-dvh pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]'
      } ${rootBgCls}`}
    >
      {/* Subtle atmospheric glows */}
      {cfg.showGlows && (
        <div
          aria-hidden="true"
          className={`pointer-events-none ${
            isPreview ? 'absolute' : 'fixed'
          } inset-0 -z-10 overflow-hidden select-none print:hidden`}
        >
          <div className="dir-orb-a absolute -top-28 -start-24 h-80 w-80 rounded-full bg-[radial-gradient(circle,rgba(29,78,216,0.16)_0%,rgba(11,58,143,0.06)_50%,transparent_72%)] blur-3xl dark:bg-[radial-gradient(circle,rgba(29,78,216,0.28)_0%,rgba(11,58,143,0.1)_48%,transparent_72%)] sm:h-[30rem] sm:w-[30rem]" />
          <div className="dir-orb-b absolute bottom-[-6rem] -end-24 h-72 w-72 rounded-full bg-[radial-gradient(circle,rgba(15,118,110,0.14)_0%,transparent_70%)] blur-3xl dark:bg-[radial-gradient(circle,rgba(45,212,191,0.16)_0%,transparent_70%)] sm:h-[26rem] sm:w-[26rem]" />
        </div>
      )}

      <main
        className={`grid w-full min-w-0 flex-1 ${
          cfg.showHeroPanel
            ? `grid-rows-[auto_1fr] @4xl:grid-rows-1 ${
                safeHeroEnd ? '@4xl:grid-cols-[1fr_1.15fr]' : '@4xl:grid-cols-[1.15fr_1fr]'
              }`
            : ''
        }`}
      >
        {/* Institutional visual panel */}
        {cfg.showHeroPanel && (
          <motion.section
            {...enter(0.02)}
            className={`ui-hero relative flex min-w-0 flex-col justify-between overflow-hidden text-white ${
              safeHeroEnd ? '@4xl:order-2' : '@4xl:order-1'
            } ${
              isCompact
                ? 'gap-3 px-5 py-4 @4xl:min-h-[560px] @4xl:gap-8 @4xl:p-10'
                : 'gap-3 px-5 py-5 sm:px-8 @4xl:min-h-[640px] @4xl:gap-10 @4xl:px-12 @4xl:py-12 @7xl:px-16'
            }`}
          >
            {heroImageSrc && !bgFailed && (
              <img
                src={heroImageSrc}
                alt=""
                aria-hidden="true"
                onError={() => setBgFailed(true)}
                style={{ opacity: Math.max(0, Math.min(100, cfg.heroImageOpacity)) / 100 }}
                className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-300"
              />
            )}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[linear-gradient(160deg,rgba(6,22,58,0.9)_0%,rgba(11,58,143,0.55)_55%,rgba(4,80,70,0.72)_100%)]"
            />

            {(cfg.showHeroEmblem || republicText || agencyText) && (
              <div className="relative z-10 flex min-w-0 items-center gap-3 @4xl:gap-4">
                {cfg.showHeroEmblem && (
                  <WilayaLogo size="md" className="shrink-0 drop-shadow-md @4xl:h-14 @4xl:w-14" />
                )}
                <div className="min-w-0 text-[11px] font-medium leading-snug text-white/90 @4xl:text-[13px]">
                  {republicText && <div className="break-words">{republicText}</div>}
                  {agencyText && (
                    <div className="mt-0.5 break-words font-bold text-white">{agencyText}</div>
                  )}
                </div>
              </div>
            )}

            <div className="relative z-10 min-w-0">
              <h2
                className={`font-display max-w-2xl font-extrabold leading-tight tracking-tight text-white ${
                  isCompact
                    ? 'text-base sm:text-lg @4xl:text-3xl'
                    : 'text-lg sm:text-2xl @4xl:text-[2.5rem] @4xl:leading-[1.1] @7xl:text-[3.25rem]'
                }`}
                style={{ textWrap: 'balance' }}
              >
                {heroTitleText}
              </h2>
              {heroDescText && (
                <p
                  className={`hidden max-w-xl leading-relaxed text-white/90 @4xl:block ${
                    isCompact ? 'mt-3 text-sm' : 'mt-5 text-[17px]'
                  }`}
                >
                  {heroDescText}
                </p>
              )}
            </div>

            <div className="relative z-10 hidden min-w-0 space-y-4 @4xl:block">
              {cfg.showStatsCards && keyFigures.length > 0 ? (
                <div
                  className={`grid max-w-xl gap-3 ${
                    keyFigures.length === 1
                      ? 'grid-cols-1'
                      : keyFigures.length === 2
                        ? 'grid-cols-2'
                        : 'grid-cols-3'
                  }`}
                >
                  {keyFigures.map((figure, index) => (
                    <motion.div
                      key={`${figure.label}-${index}`}
                      {...enter(0.1 + index * 0.05)}
                      className="min-w-0 rounded-xl border border-white/15 bg-white/[0.08] px-3 py-3 backdrop-blur-xs"
                    >
                      <div className="font-mono-tabular text-3xl font-extrabold leading-none tabular-nums text-white">
                        {figure.value}
                      </div>
                      <div className="mt-1.5 truncate text-xs font-semibold text-white/90">
                        {figure.label}
                      </div>
                    </motion.div>
                  ))}
                </div>
              ) : (
                <ol className="flex flex-wrap items-center gap-3 text-sm font-semibold text-white">
                  {heroSteps.map(({ icon: StepIcon, label }, index) => (
                    <li key={label} className="flex items-center gap-3">
                      {index > 0 && <span aria-hidden="true" className="h-px w-8 bg-white/40" />}
                      <span className="flex items-center gap-2">
                        <span className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/30 bg-white/15 backdrop-blur-xs">
                          <StepIcon className="h-4 w-4" strokeWidth={2} />
                        </span>
                        {label}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
              {cfg.showHeroCaption && heroCaptionText && (
                <p className="text-xs text-white/80">{heroCaptionText}</p>
              )}
            </div>
          </motion.section>
        )}

        {/* Authentication panel */}
        <section
          className={`relative flex w-full min-w-0 flex-col ${
            safeHeroEnd ? '@4xl:order-1' : '@4xl:order-2'
          }`}
        >
          {cfg.showTopAccentBar && (
            <div
              aria-hidden="true"
              className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-primary via-primary-bright to-emerald"
            />
          )}
          {cfg.showHeader && (
            <header
              className={`flex w-full min-w-0 items-center justify-between gap-2 ${sidePadCls} ${
                isCompact ? 'pt-3' : 'pt-4 @4xl:pt-8'
              }`}
            >
              <div
                className={`${cfg.showHeroPanel ? 'hidden' : 'flex'} min-w-0 flex-1 items-center gap-2 text-xs font-bold tracking-[0.06em] sm:gap-2.5 sm:text-[13px] ${
                  useIsolatedPreviewTheme
                    ? isDark
                      ? 'text-[#7aa7ff]'
                      : 'text-[#0b3a8f]'
                    : 'text-primary'
                }`}
              >
                {cfg.showHeaderLogo && <WilayaLogo size="sm" className="shrink-0" />}
                <span className="truncate whitespace-nowrap">{brandText}</span>
              </div>
              <div className="ms-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
                {cfg.showPwaButton && !isPreview && <PWAInstallButton compactOnMobile />}
                {cfg.showPwaButton && isPreview && (
                  <span
                    className={`inline-flex min-h-8 items-center gap-1 rounded-[var(--radius-control)] border px-2 text-[11px] font-semibold ${headerBtnCls}`}
                  >
                    PWA
                  </span>
                )}
                {cfg.showThemeToggle && (onToggleTheme || isPreview) && (
                  <button
                    type="button"
                    onClick={isPreview ? undefined : onToggleTheme}
                    aria-label={isDark ? t('themeLight') : t('themeDark')}
                    title={isDark ? t('themeLight') : t('themeDark')}
                    className={`inline-flex ${
                      isPreview ? 'min-h-8 w-8' : 'min-h-10 w-10'
                    } shrink-0 items-center justify-center rounded-[var(--radius-control)] border shadow-xs transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-bright cursor-pointer ${headerBtnCls}`}
                  >
                    {isDark ? (
                      <Sun className="h-3.5 w-3.5 shrink-0 text-amber" strokeWidth={1.9} />
                    ) : (
                      <Moon className="h-3.5 w-3.5 shrink-0 text-primary" strokeWidth={1.9} />
                    )}
                  </button>
                )}
                {cfg.showLangToggle && (
                  <button
                    type="button"
                    onClick={isPreview ? undefined : toggleLang}
                    aria-label={t('loginLangAria')}
                    className={`inline-flex ${
                      isPreview ? 'min-h-8 px-2 text-[11px]' : 'min-h-10 px-2.5 sm:px-3 text-xs'
                    } shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[var(--radius-control)] border font-semibold shadow-xs transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-bright cursor-pointer ${headerBtnCls}`}
                  >
                    <Globe className="h-3.5 w-3.5 shrink-0 text-emerald" strokeWidth={1.75} />
                    <span>{effectiveLang === 'fr' ? 'العربية' : 'Français'}</span>
                  </button>
                )}
              </div>
            </header>
          )}

          <div
            className={`flex w-full min-w-0 flex-1 items-start justify-center ${sidePadCls} ${
              isCompact ? 'py-5' : 'py-6 @4xl:items-center @4xl:py-10'
            }`}
          >
            <motion.div {...enter(0.06)} className="w-full max-w-[440px] min-w-0">
              {/* Optional Announcement Banner & Maintenance Alert above main grid */}
              {(cfg.maintenanceMode || (cfg.bannerEnabled && (bannerTitle || bannerMessage))) && (
                <div
                  className="mb-5 w-full min-w-0 space-y-2"
                >
                  {cfg.maintenanceMode && (
                    <div
                      role="status"
                      className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm ${
                        useIsolatedPreviewTheme && !isDark
                          ? 'border-amber-300 bg-amber-50 text-amber-950'
                          : 'border-amber/40 bg-amber/12 text-ink'
                      }`}
                    >
                      <Wrench
                        className={`mt-0.5 h-4 w-4 shrink-0 ${
                          useIsolatedPreviewTheme && !isDark ? 'text-amber-700' : 'text-amber'
                        }`}
                        strokeWidth={2}
                      />
                      <div className="min-w-0">
                        <strong className="block font-bold">
                          {isAr ? 'وضع الصيانة مفعّل' : 'Maintenance en cours'}
                        </strong>
                        <span className="mt-0.5 block leading-relaxed opacity-90">
                          {maintenanceMsg}
                        </span>
                        {cfg.maintenanceBlockNonAdmin && (
                          <span className="mt-1 block text-[11px] font-semibold opacity-80">
                            {isAr
                              ? 'الدخول مقفول مؤقتًا لغير المسؤولين · حسابات الإدارة تبقى نشطة.'
                              : 'Connexions non-admin suspendues · Les comptes administrateurs restent autorisés.'}
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  {cfg.bannerEnabled && (bannerTitle || bannerMessage) && (
                    <div
                      role="status"
                      className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm ${bannerStyle.box}`}
                    >
                      <BannerIcon
                        className={`mt-0.5 h-4 w-4 shrink-0 ${bannerStyle.iconColor}`}
                        strokeWidth={2}
                      />
                      <div className="min-w-0">
                        {bannerTitle && <strong className="block font-bold">{bannerTitle}</strong>}
                        {bannerMessage && (
                          <span className="mt-0.5 block leading-relaxed opacity-90">
                            {bannerMessage}
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className={isCompact ? 'mb-4' : 'mb-6 @4xl:mb-8'}>
                <h1
                  className={`font-display font-extrabold tracking-tight ${inkTextCls} ${
                    isCompact ? 'text-lg sm:text-xl' : 'text-2xl @4xl:text-[1.85rem] @4xl:leading-tight'
                  }`}
                  style={{ textWrap: 'balance' }}
                >
                  {cardTitle}
                </h1>
                {cardSubtitle && (
                  <p className={`mt-2 text-sm leading-relaxed ${mutedTextCls}`}>
                    {cardSubtitle}
                  </p>
                )}
              </div>

              {displayedError && (
                <div
                  role="alert"
                  aria-live="polite"
                  className="mb-4 flex items-start gap-2.5 rounded-[var(--radius-control)] border border-ruby/35 bg-ruby/10 p-3 text-sm font-medium text-ruby sm:mb-5 sm:p-3.5"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2} />
                  <span className="font-mono-tabular">{displayedError}</span>
                </div>
              )}

              <form
                onSubmit={handleSubmit}
                noValidate
                className={isCompact ? 'space-y-3' : 'space-y-4 @4xl:space-y-5'}
              >
                {/* Anti-spam honeypot */}
                <div className="sr-only" aria-hidden="true">
                  <label htmlFor="login-website-hp">Site web</label>
                  <input
                    id="login-website-hp"
                    type="text"
                    name="website"
                    tabIndex={-1}
                    autoComplete="off"
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                  />
                </div>

                {effectiveNeedsSetup && (
                  <div>
                    <label
                      htmlFor="setup-fullname"
                      className={`mb-1.5 block text-sm font-semibold ${inkTextCls}`}
                    >
                      {isAr ? 'الاسم الكامل' : 'Nom complet'}
                    </label>
                    <input
                      id="setup-fullname"
                      type="text"
                      required
                      autoComplete="name"
                      readOnly={isPreview}
                      aria-invalid={Boolean(fieldErrors.fullName)}
                      value={fullName}
                      onChange={(e) => {
                        if (isPreview) return;
                        setFullName(e.target.value);
                        if (fieldErrors.fullName) {
                          setFieldErrors((prev) => ({ ...prev, fullName: undefined }));
                        }
                      }}
                      className={`${inputClass} ${
                        fieldErrors.fullName
                          ? 'border-ruby focus:border-ruby focus:ring-ruby/25 focus-visible:border-ruby focus-visible:ring-ruby/30'
                          : ''
                      }`}
                    />
                    {fieldErrors.fullName && (
                      <p role="alert" className="mt-1.5 text-xs font-medium text-ruby">
                        {fieldErrors.fullName}
                      </p>
                    )}
                  </div>
                )}

                <div>
                  <label
                    htmlFor="login-username"
                    className={`mb-1.5 block text-sm font-semibold ${inkTextCls}`}
                  >
                    {isAr ? 'اسم المستخدم' : 'Identifiant'}
                  </label>
                  <div className="relative">
                    <User
                      className={`pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 ${mutedTextCls}`}
                      strokeWidth={1.75}
                    />
                    <input
                      id="login-username"
                      type="text"
                      required
                      readOnly={isPreview}
                      autoComplete="username"
                      autoCapitalize="off"
                      autoCorrect="off"
                      spellCheck={false}
                      enterKeyHint="next"
                      aria-invalid={Boolean(fieldErrors.username)}
                      placeholder={
                        isAr ? 'اسم المستخدم الخاص بك' : 'Votre identifiant'
                      }
                      value={username}
                      onChange={(e) => {
                        if (isPreview) return;
                        setUsername(e.target.value);
                        if (fieldErrors.username) {
                          setFieldErrors((prev) => ({ ...prev, username: undefined }));
                        }
                      }}
                      className={`${inputClass} ps-10 ${
                        fieldErrors.username
                          ? 'border-ruby focus:border-ruby focus:ring-ruby/25 focus-visible:border-ruby focus-visible:ring-ruby/30'
                          : ''
                      }`}
                    />
                  </div>
                  {fieldErrors.username && (
                    <p role="alert" className="mt-1.5 text-xs font-medium text-ruby">
                      {fieldErrors.username}
                    </p>
                  )}
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-3">
                    <label
                      htmlFor="login-password"
                      className={`block text-sm font-semibold ${inkTextCls}`}
                    >
                      {isAr ? 'كلمة المرور' : 'Mot de passe'}
                    </label>
                    {!effectiveNeedsSetup && cfg.showForgotPassword && (
                      <button
                        type="button"
                        onClick={() => setShowForgotHelp((prev) => !prev)}
                        aria-expanded={showForgotHelp}
                        className={`-my-2 inline-flex min-h-9 items-center text-xs font-semibold hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-bright cursor-pointer sm:text-[13px] ${linkCls}`}
                      >
                        {isAr ? 'هل نسيت كلمة المرور؟' : 'Mot de passe oublié ?'}
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Lock
                      className={`pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 ${mutedTextCls}`}
                      strokeWidth={1.75}
                    />
                    <input
                      id="login-password"
                      type={showPwd ? 'text' : 'password'}
                      required
                      readOnly={isPreview}
                      aria-invalid={Boolean(fieldErrors.password)}
                      autoComplete={effectiveNeedsSetup ? 'new-password' : 'current-password'}
                      autoCapitalize="off"
                      autoCorrect="off"
                      spellCheck={false}
                      enterKeyHint="go"
                      placeholder={
                        effectiveNeedsSetup
                          ? isAr
                            ? '8 أحرف على الأقل (حرف + رقم)'
                            : 'Min. 8 caractères (lettre + chiffre)'
                          : isAr
                            ? 'أدخل كلمة المرور'
                            : 'Saisissez votre mot de passe'
                      }
                      value={password}
                      onKeyDown={handleCapsLockCheck}
                      onKeyUp={handleCapsLockCheck}
                      onBlur={() => setCapsLockOn(false)}
                      onChange={(e) => {
                        if (isPreview) return;
                        setPassword(e.target.value);
                        if (fieldErrors.password) {
                          setFieldErrors((prev) => ({ ...prev, password: undefined }));
                        }
                      }}
                      className={`${inputClass} ps-10 pe-12 ${
                        fieldErrors.password
                          ? 'border-ruby focus:border-ruby focus:ring-ruby/25 focus-visible:border-ruby focus-visible:ring-ruby/30'
                          : ''
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPwd((s) => !s)}
                      aria-pressed={showPwd}
                      aria-label={showPwd ? t('loginHidePassword') : t('loginShowPassword')}
                      className={`absolute end-0.5 top-1/2 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-[var(--radius-control)] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-primary-bright cursor-pointer ${mutedTextCls}`}
                    >
                      {showPwd ? (
                        <EyeOff className="h-4 w-4" strokeWidth={1.75} />
                      ) : (
                        <Eye className="h-4 w-4" strokeWidth={1.75} />
                      )}
                    </button>
                  </div>
                  {cfg.showCapsLockWarning && capsLockOn && (
                    <p
                      role="status"
                      aria-live="polite"
                      className="mt-1.5 flex items-center gap-1.5 text-xs font-semibold text-amber"
                    >
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                      <span>{t('loginCapsLock')}</span>
                    </p>
                  )}
                  {fieldErrors.password && (
                    <p role="alert" className="mt-1.5 text-xs font-medium text-ruby">
                      {fieldErrors.password}
                    </p>
                  )}
                  {!effectiveNeedsSetup && cfg.showForgotPassword && showForgotHelp && (
                    <p
                      role="status"
                      className={`mt-2 rounded-[var(--radius-control)] border px-3 py-2 text-xs leading-relaxed ${borderLineCls} ${
                        useIsolatedPreviewTheme
                          ? isDark
                            ? 'bg-[#0c1a2c] text-[#eaf2ff]'
                            : 'bg-[#eef3fa] text-[#0b1b33]'
                          : 'bg-canvas-soft text-ink'
                      }`}
                    >
                      {forgotHintText}
                    </p>
                  )}
                </div>

                {effectiveNeedsSetup && cfg.showSeedDemoCheckbox && (
                  <label
                    className={`flex cursor-pointer items-start gap-2.5 rounded-[var(--radius-control)] border p-3 text-xs leading-relaxed ${
                      useIsolatedPreviewTheme && !isDark
                        ? 'border-teal-300 bg-teal-50 text-[#0b1b33]'
                        : 'border-emerald/30 bg-emerald/10 text-ink'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={seedDemoTeam}
                      onChange={(e) => {
                        if (!isPreview) setSeedDemoTeam(e.target.checked);
                      }}
                      className="mt-0.5 h-4 w-4 accent-[var(--color-emerald)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-bright"
                    />
                    <span>
                      <strong className="block font-bold text-emerald">
                        {t('seedDemoLabel')}
                      </strong>
                      <span className={`mt-0.5 block ${mutedTextCls}`}>
                        {t('loginSetupDemoHint')}
                      </span>
                    </span>
                  </label>
                )}

                <Button
                  type={isPreview ? 'button' : 'submit'}
                  variant="primary"
                  disabled={submitting || isLocked}
                  className={`mt-2 w-full gap-2.5 rounded-xl! px-6 font-bold shadow-[0_12px_24px_-12px_rgba(11,58,143,0.8)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-bright ${
                    isCompact ? 'min-h-11! py-2.5 text-sm!' : 'min-h-13! py-3 text-base!'
                  }`}
                >
                  {submitting && (
                    <Loader2
                      className={reduce ? 'h-4 w-4 shrink-0' : 'h-4 w-4 shrink-0 animate-spin'}
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                  )}
                  <span className="whitespace-nowrap">
                    {submitting
                      ? t('loginSubmitting')
                      : isLocked
                        ? formatCountdown(lockoutSec)
                        : submitLabel}
                  </span>
                  {!submitting && !isLocked && (
                    <ArrowRight className="h-4.5 w-4.5 shrink-0 rtl:rotate-180" strokeWidth={2.2} aria-hidden="true" />
                  )}
                </Button>

              </form>

              {hasSupportInfo && (
                <div
                  className={`mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-[var(--radius-control)] border px-3 py-2 text-xs ${borderLineCls} ${
                    useIsolatedPreviewTheme
                      ? isDark
                        ? 'bg-[#0c1a2c] text-[#9badc5]'
                        : 'bg-[#eef3fa] text-[#42536b]'
                      : 'bg-canvas-soft text-muted'
                  }`}
                >
                  {cfg.supportPhone.trim() && (
                    <a
                      href={`tel:${cfg.supportPhone.replace(/[^0-9+]/g, '')}`}
                      onClick={isPreview ? (e) => e.preventDefault() : undefined}
                      className={`inline-flex items-center gap-1.5 font-semibold hover:text-primary ${inkTextCls}`}
                    >
                      <Phone className="h-3.5 w-3.5 text-emerald" strokeWidth={1.8} />
                      <span dir="ltr">{cfg.supportPhone.trim()}</span>
                    </a>
                  )}
                  {cfg.supportEmail.trim() && (
                    <a
                      href={`mailto:${cfg.supportEmail.trim()}`}
                      onClick={isPreview ? (e) => e.preventDefault() : undefined}
                      className={`inline-flex items-center gap-1.5 font-semibold hover:text-primary ${inkTextCls}`}
                    >
                      <Mail className="h-3.5 w-3.5 text-primary" strokeWidth={1.8} />
                      <span>{cfg.supportEmail.trim()}</span>
                    </a>
                  )}
                </div>
              )}
            </motion.div>
          </div>

          {cfg.showFooter && (
            <footer
              className={`flex w-full flex-col items-center gap-0.5 text-center text-[11.5px] ${sidePadCls} ${
                isCompact ? 'pb-3' : 'pb-4 @4xl:pb-6'
              } ${mutedTextCls}`}
            >
              <span>{footerText}</span>
              {hasFooterLinks && (
                <nav
                  aria-label={t('loginFooterLegalLabel')}
                  className="flex flex-wrap items-center justify-center gap-x-3 gap-y-0"
                >
                  {cfg.showPrivacyLink && (
                    <a
                      href="/confidentialite"
                      onClick={(e) => {
                        if (isPreview) {
                          e.preventDefault();
                          return;
                        }
                        if (onOpenLegal) {
                          e.preventDefault();
                          onOpenLegal('privacy');
                        }
                      }}
                      className={`inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap font-semibold hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-bright ${inkTextCls}`}
                    >
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald" strokeWidth={1.75} />
                      <span>{isAr ? 'الخصوصية' : 'Confidentialité'}</span>
                    </a>
                  )}
                  {cfg.showTermsLink && (
                    <a
                      href="/conditions"
                      onClick={(e) => {
                        if (isPreview) {
                          e.preventDefault();
                          return;
                        }
                        if (onOpenLegal) {
                          e.preventDefault();
                          onOpenLegal('terms');
                        }
                      }}
                      className={`inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap font-semibold hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-bright ${inkTextCls}`}
                    >
                      <FileText className="h-3.5 w-3.5 text-primary" strokeWidth={1.75} />
                      <span>{isAr ? 'الشروط' : 'Conditions'}</span>
                    </a>
                  )}
                  {cfg.showCookieLink && (onOpenCookieSettings || isPreview) && (
                    <button
                      type="button"
                      onClick={isPreview ? undefined : onOpenCookieSettings}
                      className={`inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap font-semibold hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-bright cursor-pointer ${inkTextCls}`}
                    >
                      <Cookie className="h-3.5 w-3.5 text-amber" strokeWidth={1.75} />
                      <span>{isAr ? 'ملفات الارتباط' : 'Cookies'}</span>
                    </button>
                  )}
                </nav>
              )}
            </footer>
          )}
        </section>
      </main>
    </div>
  );
};
