import React, { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  CheckCircle2,
  Cookie,
  Eye,
  EyeOff,
  FileText,
  Globe,
  HelpCircle,
  Loader2,
  Lock,
  ShieldCheck,
  User,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { CIRCONSCRIPTIONS, EPICS } from '../data/anomaliesData';
import { useI18n } from '../i18n';
import { ApiError } from '../utils/api';
import { trackAnalyticsEvent } from '../utils/consentAndAnalytics';
import algiersBackdropImg from '../assets/images/algiers_bay_twilight_1797889114340.jpg';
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

interface LoginScreenProps {
  onOpenLegal?: (kind: 'privacy' | 'terms') => void;
  onOpenCookieSettings?: () => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  onOpenLegal,
  onOpenCookieSettings,
}) => {
  const { needsSetup, login, bootstrapAdmin } = useAuth();
  const { lang, toggleLang, t } = useI18n();
  const reduce = useReducedMotion();

  const [username, setUsername] = useState(needsSetup ? 'admin' : '');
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
    | 'generic'
  >(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [lockoutSec, setLockoutSec] = useState(0);
  const [fieldErrors, setFieldErrors] = useState<{
    fullName?: string;
    username?: string;
    password?: string;
  }>({});

  const keyFigures = [
    { value: String(CIRCONSCRIPTIONS.length), label: t('loginStatCirconscriptions') },
    { value: String(TOTAL_COMMUNES), label: t('loginStatCommunes') },
    { value: String(EPICS.length), label: t('loginStatOrganismes') },
  ];

  useEffect(() => {
    formStartedAtRef.current = Date.now();
    if (needsSetup) {
      setUsername((prev) => prev || 'admin');
    }
  }, [needsSetup]);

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
    if (needsSetup) {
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
    if (submitting || lockoutSec > 0) return;
    setErrorKey(null);
    setErrorText(null);
    if (!validateFields()) return;

    trackAnalyticsEvent({
      eventType: 'cta_click',
      path: '/',
      label: needsSetup ? 'bootstrap_admin_submit' : 'login_submit',
    });

    setSubmitting(true);
    try {
      const antiSpam = {
        website,
        formStartedAt: formStartedAtRef.current,
      };
      if (needsSetup) {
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
        if (err.code === 'ACCOUNT_LOCKED') {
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
    setCapsLockOn(e.getModifierState('CapsLock'));
  };

  const enter = (delay: number) => ({
    initial: reduce ? false : { opacity: 0, y: 10 },
    animate: { opacity: 1, y: 0 },
    transition: {
      duration: 0.24,
      delay: reduce ? 0 : delay,
      ease: [0.16, 1, 0.3, 1] as const,
    },
  });

  const inputClass =
    'w-full min-h-12 rounded-[var(--radius-control)] border border-line bg-surface px-4 py-2.5 text-base leading-normal text-ink placeholder:text-muted transition-colors duration-150 focus:border-primary-bright focus:outline-none focus:ring-2 focus:ring-primary-bright/30 focus-visible:border-primary-bright focus-visible:ring-2 focus-visible:ring-primary-bright/35';

  const isLocked = lockoutSec > 0;

  return (
    <div className="relative isolate flex min-h-dvh w-full min-w-0 flex-col overflow-x-clip bg-canvas pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-ink">
      {/* Subtle animated atmospheric glows (GPU transform/opacity only, respects reduced-motion) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 overflow-hidden select-none print:hidden"
      >
        <div className="dir-orb-a absolute -top-28 -start-24 h-80 w-80 rounded-full bg-[radial-gradient(circle,rgba(29,78,216,0.16)_0%,rgba(11,58,143,0.06)_50%,transparent_72%)] blur-3xl dark:bg-[radial-gradient(circle,rgba(29,78,216,0.28)_0%,rgba(11,58,143,0.1)_48%,transparent_72%)] sm:h-[30rem] sm:w-[30rem]" />
        <div className="dir-orb-b absolute bottom-[-6rem] -end-24 h-72 w-72 rounded-full bg-[radial-gradient(circle,rgba(15,118,110,0.14)_0%,transparent_70%)] blur-3xl dark:bg-[radial-gradient(circle,rgba(45,212,191,0.16)_0%,transparent_70%)] sm:h-[26rem] sm:w-[26rem]" />
      </div>

      <header className="mx-auto flex w-full min-w-0 max-w-6xl items-center justify-between gap-2 px-3 py-2.5 sm:gap-4 sm:px-6 sm:py-5">
        <div className="flex min-w-0 flex-1 items-center gap-2 text-xs font-bold tracking-[0.06em] text-primary sm:gap-2.5 sm:text-[13px]">
          <WilayaLogo size="sm" className="shrink-0" />
          <span className="truncate whitespace-nowrap">{t('loginBrand')}</span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <PWAInstallButton compactOnMobile />
          <button
            type="button"
            onClick={toggleLang}
            aria-label={t('loginLangAria')}
            className="inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[var(--radius-control)] border border-line bg-surface/90 px-2.5 text-xs font-semibold text-ink shadow-xs transition-colors duration-150 hover:bg-canvas-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-bright sm:px-3 cursor-pointer"
          >
            <Globe className="h-3.5 w-3.5 shrink-0 text-emerald" strokeWidth={1.75} />
            <span>{lang === 'fr' ? 'العربية' : 'Français'}</span>
          </button>
        </div>
      </header>

      <main className="mx-auto grid w-full min-w-0 max-w-6xl flex-1 items-stretch gap-3.5 px-3 pb-4 sm:gap-5 sm:px-6 sm:pb-6 lg:grid-cols-[1.06fr_.94fr] lg:gap-7 lg:pb-10">
        {/* Institutional visual card with atmospheric Algiers bay photograph & WCAG AA midnight-blue scrim */}
        <motion.section
          {...enter(0.02)}
          className="ui-hero order-2 relative flex min-w-0 flex-col justify-between gap-4 overflow-hidden rounded-[var(--radius-card)] p-4 text-white shadow-3 sm:gap-6 sm:p-6 lg:order-1 lg:min-h-[540px] lg:p-8"
        >
          {!bgFailed && (
            <img
              src={algiersBackdropImg}
              alt=""
              aria-hidden="true"
              onError={() => setBgFailed(true)}
              className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-55 transition-opacity duration-300"
            />
          )}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#061c46]/90 via-[#0b3a8f]/58 to-[#061c46]/94"
          />

          <div className="relative z-10 min-w-0">
            <div className="flex items-center gap-3 lg:gap-3.5">
              <div className="shrink-0 rounded-2xl bg-white/10 p-1.5 ring-1 ring-white/20 backdrop-blur-sm">
                <WilayaLogo size="md" className="drop-shadow-md lg:h-12 lg:w-12" />
              </div>
              <div className="min-w-0 text-[11px] font-semibold leading-snug text-white/95 lg:text-xs">
                <div className="break-words">{t('loginRepublic')}</div>
                <div className="mt-0.5 break-words font-bold text-white">{t('loginAgency')}</div>
              </div>
            </div>

            <h2
              className="font-display mt-4 max-w-lg text-lg font-extrabold leading-tight tracking-tight text-white sm:mt-5 sm:text-2xl lg:mt-8 lg:text-[2rem]"
              style={{ textWrap: 'balance' }}
            >
              {t('loginHeroTitle')}
            </h2>
            <p className="mt-3.5 hidden max-w-md text-[15px] leading-relaxed text-white/90 lg:block">
              {t('loginHeroDesc')}
            </p>
          </div>

          <div className="relative z-10 min-w-0 border-t border-white/20 pt-3.5 lg:pt-5">
            <div className="grid grid-cols-3 gap-2 sm:gap-3 lg:gap-4">
              {keyFigures.map((figure, index) => (
                <motion.div
                  key={figure.label}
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
            <p className="mt-4 hidden text-xs text-white/80 lg:block">
              {t('loginMapRegionCaption')}
            </p>
          </div>
        </motion.section>

        {/* Authentication card */}
        <motion.section
          {...enter(0.06)}
          className="ui-card order-1 relative flex min-w-0 flex-col justify-center overflow-hidden p-4 shadow-3 sm:p-8 lg:order-2 lg:p-10"
        >
          <div
            aria-hidden="true"
            className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-primary via-primary-bright to-emerald"
          />

          <div className="mb-4 sm:mb-5 lg:mb-6">
            <div className="mb-3 inline-flex items-center gap-1.5 rounded-lg border border-primary/20 bg-primary/8 px-2.5 py-1 text-[11px] font-bold text-primary">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
              <span>{lang === 'ar' ? 'ولوج مؤمّن · ولاية الجزائر' : 'Accès sécurisé · Wilaya 16'}</span>
            </div>
            <h1
              className="font-display text-xl font-extrabold tracking-tight text-ink sm:text-[1.65rem]"
              style={{ textWrap: 'balance' }}
            >
              {needsSetup ? t('firstSetupTitle') : t('loginTitle')}
            </h1>
            <p className="mt-1 text-sm leading-relaxed text-muted sm:mt-1.5">
              {needsSetup ? t('firstSetupSubtitle') : t('loginSubtitle')}
            </p>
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

          <form onSubmit={handleSubmit} noValidate className="space-y-3.5 sm:space-y-4">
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

            {needsSetup && (
              <div>
                <label
                  htmlFor="setup-fullname"
                  className="mb-1.5 block text-sm font-semibold text-ink"
                >
                  {t('fullName')}
                </label>
                <input
                  id="setup-fullname"
                  type="text"
                  required
                  autoComplete="name"
                  aria-invalid={Boolean(fieldErrors.fullName)}
                  value={fullName}
                  onChange={(e) => {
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
                className="mb-1.5 block text-sm font-semibold text-ink"
              >
                {t('username')}
              </label>
              <div className="relative">
                <User
                  className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                  strokeWidth={1.75}
                />
                <input
                  id="login-username"
                  type="text"
                  required
                  autoComplete="username"
                  autoCapitalize="off"
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint="next"
                  aria-invalid={Boolean(fieldErrors.username)}
                  placeholder={t('loginUsernamePlaceholder')}
                  value={username}
                  onChange={(e) => {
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
                className="mb-1.5 block text-sm font-semibold text-ink"
              >
                {t('password')}
              </label>
              <div className="relative">
                <Lock
                  className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                  strokeWidth={1.75}
                />
                <input
                  id="login-password"
                  type={showPwd ? 'text' : 'password'}
                  required
                  aria-invalid={Boolean(fieldErrors.password)}
                  autoComplete={needsSetup ? 'new-password' : 'current-password'}
                  autoCapitalize="off"
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint="go"
                  placeholder={
                    needsSetup
                      ? t('loginSetupPasswordPlaceholder')
                      : t('loginPasswordPlaceholder')
                  }
                  value={password}
                  onKeyDown={handleCapsLockCheck}
                  onKeyUp={handleCapsLockCheck}
                  onBlur={() => setCapsLockOn(false)}
                  onChange={(e) => {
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
                  className="absolute end-0.5 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-[var(--radius-control)] text-muted transition-colors duration-150 hover:bg-canvas-soft hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-primary-bright cursor-pointer"
                >
                  {showPwd ? (
                    <EyeOff className="h-4 w-4" strokeWidth={1.75} />
                  ) : (
                    <Eye className="h-4 w-4" strokeWidth={1.75} />
                  )}
                </button>
              </div>
              {capsLockOn && (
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

            {needsSetup && (
              <label className="flex cursor-pointer items-start gap-2.5 rounded-[var(--radius-control)] border border-emerald/30 bg-emerald/10 p-3 text-xs leading-relaxed text-ink">
                <input
                  type="checkbox"
                  checked={seedDemoTeam}
                  onChange={(e) => setSeedDemoTeam(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[var(--color-emerald)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-bright"
                />
                <span>
                  <strong className="block font-bold text-emerald">
                    {t('seedDemoLabel')}
                  </strong>
                  <span className="mt-0.5 block text-muted">
                    {t('loginSetupDemoHint')}
                  </span>
                </span>
              </label>
            )}

            <Button
              type="submit"
              variant="primary"
              disabled={submitting || isLocked}
              className="mt-1 min-h-12 w-full px-6 py-3 text-[15px] font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-bright"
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
                    : needsSetup
                      ? t('loginSetupSubmitBtn')
                      : t('loginSubmitBtn')}
              </span>
            </Button>

            {!needsSetup && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setShowForgotHelp((prev) => !prev)}
                  aria-expanded={showForgotHelp}
                  className="inline-flex min-h-10 items-center gap-1.5 text-xs font-semibold text-muted transition-colors hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-bright cursor-pointer"
                >
                  <HelpCircle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                  <span>{t('loginForgotPassword')}</span>
                </button>
                {showForgotHelp && (
                  <p
                    role="status"
                    className="mt-1.5 rounded-[var(--radius-control)] border border-line bg-canvas-soft px-3 py-2 text-xs leading-relaxed text-ink"
                  >
                    {t('loginForgotHint')}
                  </p>
                )}
              </div>
            )}
          </form>

          <div className="mt-5 flex items-start gap-2.5 border-t border-line pt-4 text-xs leading-relaxed text-muted">
            <CheckCircle2
              className="mt-0.5 h-4 w-4 shrink-0 text-emerald"
              strokeWidth={1.75}
            />
            <span>{t('loginSecurityNote')}</span>
          </div>
        </motion.section>
      </main>

      <footer className="mx-auto flex w-full max-w-6xl flex-col items-center justify-between gap-2 px-3.5 pb-4 text-center text-xs text-muted sm:flex-row sm:px-6 sm:pb-5 sm:text-start">
        <span>{t('appSubtitle')}</span>
        <nav
          aria-label={t('loginFooterLegalLabel')}
          className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1"
        >
          <a
            href="/confidentialite"
            onClick={
              onOpenLegal
                ? (e) => {
                    e.preventDefault();
                    onOpenLegal('privacy');
                  }
                : undefined
            }
            className="inline-flex min-h-10 items-center gap-1.5 whitespace-nowrap font-semibold text-ink hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-bright"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-emerald" strokeWidth={1.75} />
            <span>{t('loginPrivacy')}</span>
          </a>
          <a
            href="/conditions"
            onClick={
              onOpenLegal
                ? (e) => {
                    e.preventDefault();
                    onOpenLegal('terms');
                  }
                : undefined
            }
            className="inline-flex min-h-10 items-center gap-1.5 whitespace-nowrap font-semibold text-ink hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-bright"
          >
            <FileText className="h-3.5 w-3.5 text-primary" strokeWidth={1.75} />
            <span>{t('loginTerms')}</span>
          </a>
          {onOpenCookieSettings && (
            <button
              type="button"
              onClick={onOpenCookieSettings}
              className="inline-flex min-h-10 items-center gap-1.5 whitespace-nowrap font-semibold text-ink hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-bright cursor-pointer"
            >
              <Cookie className="h-3.5 w-3.5 text-amber" strokeWidth={1.75} />
              <span>{t('loginCookies')}</span>
            </button>
          )}
        </nav>
      </footer>
    </div>
  );
};
