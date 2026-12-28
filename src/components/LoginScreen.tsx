import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Cookie,
  Eye,
  EyeOff,
  FileText,
  Globe,
  HelpCircle,
  Info,
  Loader2,
  Lock,
  Mail,
  Moon,
  Phone,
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
  const badgeText = pickLocalized(
    effectiveLang,
    cfg.securityBadgeFr,
    cfg.securityBadgeAr,
    isAr ? 'ولوج مؤمّن · ولاية الجزائر' : 'Accès sécurisé · Wilaya 16'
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
  const securityNoteText = pickLocalized(
    effectiveLang,
    cfg.securityNoteFr,
    cfg.securityNoteAr,
    t('loginSecurityNote')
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
      ? 'bg-[#07111f] text-[#eaf2ff]'
      : 'bg-[#f6f8fb] text-[#0b1b33]'
    : 'bg-canvas text-ink';
  const cardSurfaceCls = useIsolatedPreviewTheme
    ? isDark
      ? 'rounded-[var(--radius-card)] border border-[#203451] bg-[#0f2036] text-[#eaf2ff]'
      : 'rounded-[var(--radius-card)] border border-[#e3e9f2] bg-white text-[#0b1b33]'
    : 'ui-card';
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
    ? `w-full ${isCompact ? 'min-h-10 py-2 text-sm' : 'min-h-11 py-2.5 text-sm'} rounded-[var(--radius-control)] border px-3.5 transition-colors focus:outline-none ${
        isDark
          ? 'border-[#203451] bg-[#0c1a2c] text-[#eaf2ff] placeholder:text-[#7c93b2]'
          : 'border-[#e3e9f2] bg-white text-[#0b1b33] placeholder:text-[#5b6b82]'
      }`
    : `w-full ${isCompact ? 'min-h-10 py-2 text-[15px]' : 'min-h-12 py-2.5 text-base'} rounded-[var(--radius-control)] border border-line bg-surface px-4 leading-normal text-ink placeholder:text-muted transition-colors duration-150 focus:border-primary-bright focus:outline-none focus:ring-2 focus:ring-primary-bright/30 focus-visible:border-primary-bright focus-visible:ring-2 focus-visible:ring-primary-bright/35`;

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
      className={`relative isolate flex w-full min-w-0 flex-col overflow-x-clip ${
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

      {cfg.showHeader && (
        <header
          className={`mx-auto flex w-full min-w-0 max-w-6xl items-center justify-between gap-2 ${
            isCompact
              ? 'px-3 py-2 sm:px-5 sm:py-3'
              : 'px-3 py-2.5 sm:gap-4 sm:px-6 sm:py-5'
          }`}
        >
          <div
            className={`flex min-w-0 flex-1 items-center gap-2 text-xs font-bold tracking-[0.06em] sm:gap-2.5 sm:text-[13px] ${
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
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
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

      {/* Optional Announcement Banner & Maintenance Alert above main grid */}
      {(cfg.maintenanceMode || (cfg.bannerEnabled && (bannerTitle || bannerMessage))) && (
        <div
          className={`mx-auto w-full min-w-0 max-w-6xl space-y-2 ${
            isCompact ? 'px-3 pb-2.5 sm:px-5' : 'px-3 pb-3 sm:px-6 sm:pb-4'
          }`}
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

      <main
        className={`mx-auto w-full min-w-0 flex-1 ${
          cfg.showHeroPanel
            ? `grid max-w-6xl items-stretch ${
                isCompact
                  ? 'gap-3 px-3 pb-3 sm:gap-4 sm:px-5 sm:pb-4 lg:grid-cols-[1.04fr_.96fr] lg:gap-5'
                  : 'gap-3.5 px-3 pb-4 sm:gap-5 sm:px-6 sm:pb-6 lg:grid-cols-[1.06fr_.94fr] lg:gap-7 lg:pb-10'
              }`
            : `flex max-w-lg items-center justify-center ${
                isCompact ? 'px-3 pb-4 sm:px-5' : 'px-3 pb-8 sm:px-6'
              }`
        }`}
      >
        {/* Institutional visual card */}
        {cfg.showHeroPanel && (
          <motion.section
            {...enter(0.02)}
            className={`ui-hero relative flex min-w-0 flex-col justify-between overflow-hidden rounded-[var(--radius-card)] text-white shadow-3 ${
              safeHeroEnd ? 'order-2 lg:order-2' : 'order-2 lg:order-1'
            } ${
              isCompact
                ? 'gap-3.5 p-4 sm:p-5 lg:min-h-[440px] lg:p-6'
                : 'gap-4 p-4 sm:gap-6 sm:p-6 lg:min-h-[540px] lg:p-8'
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
              className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#061c46]/90 via-[#0b3a8f]/58 to-[#061c46]/94"
            />

            <div className="relative z-10 min-w-0">
              {(cfg.showHeroEmblem || republicText || agencyText) && (
                <div className="flex items-center gap-3 lg:gap-3.5">
                  {cfg.showHeroEmblem && (
                    <div className="shrink-0 rounded-2xl bg-white/10 p-1.5 ring-1 ring-white/20 backdrop-blur-sm">
                      <WilayaLogo size="md" className="drop-shadow-md lg:h-12 lg:w-12" />
                    </div>
                  )}
                  <div className="min-w-0 text-[11px] font-semibold leading-snug text-white/95 lg:text-xs">
                    {republicText && <div className="break-words">{republicText}</div>}
                    {agencyText && (
                      <div className="mt-0.5 break-words font-bold text-white">{agencyText}</div>
                    )}
                  </div>
                </div>
              )}

              <h2
                className={`font-display max-w-lg font-extrabold leading-tight tracking-tight text-white ${
                  isCompact
                    ? 'mt-3 text-lg sm:text-xl lg:mt-5 lg:text-2xl'
                    : 'mt-4 text-lg sm:mt-5 sm:text-2xl lg:mt-8 lg:text-[2rem]'
                }`}
                style={{ textWrap: 'balance' }}
              >
                {heroTitleText}
              </h2>
              {heroDescText && (
                <p
                  className={`${
                    isCompact
                      ? 'mt-2.5 hidden max-w-md text-sm leading-relaxed text-white/90 lg:block'
                      : 'mt-3.5 hidden max-w-md text-[15px] leading-relaxed text-white/90 lg:block'
                  }`}
                >
                  {heroDescText}
                </p>
              )}
            </div>

            {((cfg.showStatsCards && keyFigures.length > 0) ||
              (cfg.showHeroCaption && heroCaptionText)) && (
              <div className="relative z-10 min-w-0 border-t border-white/20 pt-3.5 lg:pt-5">
                {cfg.showStatsCards && keyFigures.length > 0 && (
                  <div
                    className={`grid gap-2 sm:gap-3 lg:gap-4 ${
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
                        className="min-w-0 rounded-xl border border-white/15 bg-white/[0.08] px-2.5 py-2.5 backdrop-blur-xs sm:px-3 sm:py-3"
                      >
                        <div className="font-mono-tabular text-xl font-extrabold leading-none tabular-nums text-white sm:text-2xl lg:text-3xl">
                          {figure.value}
                        </div>
                        <div className="mt-1 truncate text-[10.5px] font-semibold text-white/90 sm:text-[11px] lg:mt-1.5 lg:text-xs">
                          {figure.label}
                        </div>
                      </motion.div>
                    ))}
                  </div>
                )}
                {cfg.showHeroCaption && heroCaptionText && (
                  <p className="mt-4 hidden text-xs text-white/80 lg:block">
                    {heroCaptionText}
                  </p>
                )}
              </div>
            )}
          </motion.section>
        )}

        {/* Authentication card */}
        <motion.section
          {...enter(0.06)}
          className={`${cardSurfaceCls} relative flex w-full min-w-0 flex-col justify-center overflow-hidden shadow-3 ${
            cfg.showHeroPanel
              ? safeHeroEnd
                ? 'order-1 lg:order-1'
                : 'order-1 lg:order-2'
              : ''
          } ${
            isCompact ? 'p-4 sm:p-6 lg:p-7' : 'p-4 sm:p-8 lg:p-10'
          }`}
        >
          {cfg.showTopAccentBar && (
            <div
              aria-hidden="true"
              className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-primary via-primary-bright to-emerald"
            />
          )}

          <div className={isCompact ? 'mb-3.5 sm:mb-4' : 'mb-4 sm:mb-5 lg:mb-6'}>
            {cfg.showSecurityBadge && badgeText && (
              <div
                className={`mb-3 inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold ${
                  useIsolatedPreviewTheme
                    ? isDark
                      ? 'border-[#2b4d82] bg-[#163059] text-[#9ec2ff]'
                      : 'border-[#c5d7f5] bg-[#eef3fa] text-[#0b3a8f]'
                    : 'border-primary/20 bg-primary/8 text-primary'
                }`}
              >
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                <span>{badgeText}</span>
              </div>
            )}
            <h1
              className={`font-display font-extrabold tracking-tight ${inkTextCls} ${
                isCompact ? 'text-lg sm:text-xl' : 'text-xl sm:text-[1.65rem]'
              }`}
              style={{ textWrap: 'balance' }}
            >
              {cardTitle}
            </h1>
            {cardSubtitle && (
              <p className={`mt-1 text-sm leading-relaxed sm:mt-1.5 ${mutedTextCls}`}>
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
            className={isCompact ? 'space-y-3' : 'space-y-3.5 sm:space-y-4'}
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
                    isAr ? 'مثال: admin أو scooter_1' : 'ex. admin ou scooter_1'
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
              <label
                htmlFor="login-password"
                className={`mb-1.5 block text-sm font-semibold ${inkTextCls}`}
              >
                {isAr ? 'كلمة المرور' : 'Mot de passe'}
              </label>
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
              className={`mt-1 w-full px-6 font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-bright ${
                isCompact ? 'min-h-10 py-2.5 text-sm' : 'min-h-12 py-3 text-[15px]'
              }`}
            >
              {submitting && (
                <Loader2
                  className={reduce ? 'h-4 w-4 shrink-0' : 'h-4 w-4 shrink-0 animate-spin'}
                  strokeWidth={2}
                  aria-hidden="true"
                />
              )}
              <span className="whitespace-nowrap font-mono-tabular">
                {submitting
                  ? t('loginSubmitting')
                  : isLocked
                    ? formatCountdown(lockoutSec)
                    : submitLabel}
              </span>
            </Button>

            {!effectiveNeedsSetup && cfg.showForgotPassword && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setShowForgotHelp((prev) => !prev)}
                  aria-expanded={showForgotHelp}
                  className={`inline-flex min-h-9 items-center gap-1.5 text-xs font-semibold transition-colors hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-bright cursor-pointer ${mutedTextCls}`}
                >
                  <HelpCircle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                  <span>{isAr ? 'هل نسيت كلمة المرور؟' : 'Mot de passe oublié ?'}</span>
                </button>
                {showForgotHelp && (
                  <p
                    role="status"
                    className={`mt-1.5 rounded-[var(--radius-control)] border px-3 py-2 text-xs leading-relaxed ${borderLineCls} ${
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
            )}
          </form>

          {cfg.showSecurityNote && securityNoteText && (
            <div
              className={`mt-5 flex items-start gap-2.5 border-t pt-4 text-xs leading-relaxed ${borderLineCls} ${mutedTextCls}`}
            >
              <CheckCircle2
                className="mt-0.5 h-4 w-4 shrink-0 text-emerald"
                strokeWidth={1.75}
              />
              <span>{securityNoteText}</span>
            </div>
          )}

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
        </motion.section>
      </main>

      {cfg.showFooter && (
        <footer
          className={`mx-auto flex w-full max-w-6xl flex-col items-center justify-between gap-2 text-center text-xs sm:flex-row sm:text-start ${
            isCompact ? 'px-3.5 pb-3 sm:px-5' : 'px-3.5 pb-4 sm:px-6 sm:pb-5'
          } ${mutedTextCls}`}
        >
          <span>{footerText}</span>
          {hasFooterLinks && (
            <nav
              aria-label={t('loginFooterLegalLabel')}
              className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1"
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
                  <span>{isAr ? 'سياسة الخصوصية' : 'Politique de confidentialité'}</span>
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
                  <span>{isAr ? 'الشروط العامة' : 'Conditions générales'}</span>
                </a>
              )}
              {cfg.showCookieLink && (onOpenCookieSettings || isPreview) && (
                <button
                  type="button"
                  onClick={isPreview ? undefined : onOpenCookieSettings}
                  className={`inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap font-semibold hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-bright cursor-pointer ${inkTextCls}`}
                >
                  <Cookie className="h-3.5 w-3.5 text-amber" strokeWidth={1.75} />
                  <span>{isAr ? 'ملفات تعريف الارتباط' : 'Gérer les cookies'}</span>
                </button>
              )}
            </nav>
          )}
        </footer>
      )}
    </div>
  );
};
