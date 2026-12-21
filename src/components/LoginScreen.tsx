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
  Lock,
  ShieldCheck,
  User,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../i18n';
import { ApiError } from '../utils/api';
import { trackAnalyticsEvent } from '../utils/consentAndAnalytics';
import { PWAInstallButton } from './PWAInstallButton';
import { WilayaLogo } from './WilayaLogo';
import { Button } from './ui';

const KEY_FIGURES = [
  { value: '57', label: 'communes' },
  { value: '14', label: 'circonscriptions' },
  { value: '16', label: 'wilaya' },
];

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
  const isAr = lang === 'ar';
  const reduce = useReducedMotion();

  const [username, setUsername] = useState(needsSetup ? 'admin' : '');
  const [fullName, setFullName] = useState('Administrateur Wilaya');
  const [password, setPassword] = useState('');
  const [seedDemoTeam, setSeedDemoTeam] = useState(true);
  const [website, setWebsite] = useState('');
  const formStartedAtRef = useRef<number>(Date.now());
  const [showPwd, setShowPwd] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{
    fullName?: string;
    username?: string;
    password?: string;
  }>({});

  useEffect(() => {
    formStartedAtRef.current = Date.now();
    if (needsSetup) {
      setUsername((prev) => prev || 'admin');
    }
  }, [needsSetup]);

  const validateFields = (): boolean => {
    const nextErrors: {
      fullName?: string;
      username?: string;
      password?: string;
    } = {};
    const cleanUser = username.trim();
    if (cleanUser.length < 3) {
      nextErrors.username = isAr
        ? 'يجب أن يحتوي اسم المستخدم على 3 أحرف على الأقل.'
        : "L'identifiant doit contenir au moins 3 caractères.";
    }
    if (needsSetup) {
      if (fullName.trim().length < 2) {
        nextErrors.fullName = isAr
          ? 'يرجى إدخال الاسم الكامل.'
          : 'Veuillez saisir votre nom complet (min. 2 caractères).';
      }
      if (
        password.length < 8 ||
        !/[A-Za-z]/.test(password) ||
        !/[0-9]/.test(password)
      ) {
        nextErrors.password = isAr
          ? 'يجب أن تتكون كلمة المرور من 8 أحرف على الأقل مع حرف ورقم.'
          : 'Minimum 8 caractères dont au moins une lettre et un chiffre.';
      }
    } else if (password.length === 0) {
      nextErrors.password = isAr
        ? 'يرجى إدخال كلمة المرور.'
        : 'Veuillez saisir votre mot de passe.';
    }

    setFieldErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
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
      if (err instanceof ApiError && err.code === 'NETWORK_ERROR') {
        setError(
          isAr
            ? 'تعذر الاتصال بالخادم أو بوسيط HTTPS. تحقق من الشبكة ثم أعد المحاولة.'
            : err.message
        );
      } else if (err instanceof ApiError || err instanceof Error) {
        const msg = err.message || '';
        if (/failed to fetch|load failed|networkerror/i.test(msg)) {
          setError(
            isAr
              ? 'تعذر الاتصال بالخادم. تحقق من الشبكة ثم أعد المحاولة.'
              : 'Impossible de joindre le serveur ou le proxy HTTPS. Vérifiez votre connexion et réessayez.'
          );
        } else {
          setError(msg);
        }
      } else {
        setError(
          isAr ? 'خطأ في الاتصال بالخادم.' : 'Erreur de connexion au serveur.'
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const enter = (delay: number) => ({
    initial: reduce ? false : { opacity: 0, y: 10 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.25, delay, ease: [0.2, 0.8, 0.2, 1] as const },
  });

  const inputClass =
    'w-full min-h-11 rounded-[var(--radius-control)] border border-line bg-surface px-3.5 py-2 text-base sm:text-sm text-ink placeholder:text-muted/80 focus:border-primary-bright focus:outline-none focus:ring-2 focus:ring-primary-bright/20';

  return (
    <div className="flex min-h-dvh flex-col bg-canvas pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-ink">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-4 sm:px-6 sm:py-5">
        <div className="flex items-center gap-2.5 text-xs font-bold uppercase tracking-[0.14em] text-primary">
          <WilayaLogo size="sm" />
          <span>Env Réseaux · Wilaya d&apos;Alger (16)</span>
        </div>
        <div className="flex items-center gap-2">
          <PWAInstallButton />
          <button
            type="button"
            onClick={toggleLang}
            aria-label="Français / العربية"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-[var(--radius-control)] border border-line bg-surface px-2.5 py-1.5 text-xs font-semibold text-muted hover:bg-canvas-soft hover:text-primary cursor-pointer"
          >
            <Globe className="h-3.5 w-3.5 text-emerald" strokeWidth={1.75} />
            <span>{lang === 'fr' ? 'العربية' : 'Français'}</span>
          </button>
        </div>
      </header>

      <main className="mx-auto grid w-full max-w-6xl flex-1 items-stretch gap-5 px-4 pb-8 sm:px-6 lg:grid-cols-[1.05fr_.95fr] lg:gap-7 lg:pb-12">
        {/* Institutional visual panel */}
        <motion.section
          {...enter(0.02)}
          className="ui-hero relative hidden min-h-[520px] overflow-hidden rounded-[var(--radius-card)] p-7 text-white shadow-3 lg:flex lg:flex-col lg:justify-between"
          aria-hidden="true"
        >
          <svg
            viewBox="0 0 260 180"
            className="pointer-events-none absolute -end-10 top-1/2 h-96 w-[28rem] -translate-y-1/2 opacity-[0.16]"
          >
            <path
              d="M46 12 L96 6 L138 22 L178 18 L206 48 L194 82 L212 110 L176 132 L132 124 L88 136 L50 116 L18 96 L28 62 L12 36 Z"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
            />
            <path
              d="M62 34 L98 28 L128 42 L158 38 L178 58 L166 80 L180 102 L148 114 L112 106 L76 116 L48 98 L56 70 L44 50 Z"
              fill="none"
              stroke="currentColor"
              strokeWidth="1"
            />
            <circle cx="120" cy="82" r="8" fill="currentColor" />
          </svg>

          <div className="relative">
            <div className="flex items-center gap-3.5">
              <WilayaLogo size="lg" className="shadow-md ring-white/30" />
              <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-white/90">
                <div>République Algérienne Démocratique et Populaire</div>
                <div className="mt-0.5 text-white">Wilaya d&apos;Alger · Supervision 16</div>
              </div>
            </div>
            <h2 className="font-display mt-7 max-w-lg text-3xl font-extrabold leading-tight tracking-tight text-white">
              Pilotage environnemental de la Wilaya d&apos;Alger.
            </h2>
            <p className="mt-4 max-w-md text-sm leading-relaxed text-white/90">
              Une seule vue pour la synthèse hebdomadaire, la cartographie
              satellite, le registre opérationnel et la traçabilité des
              interventions.
            </p>
          </div>

          <div className="relative grid grid-cols-3 gap-3 border-t border-white/25 pt-6">
            {KEY_FIGURES.map((figure, index) => (
              <motion.div key={figure.label} {...enter(0.12 + index * 0.07)}>
                <div className="font-mono-tabular text-3xl font-extrabold tabular-nums text-white">
                  {figure.value}
                </div>
                <div className="mt-1 text-[10px] font-bold uppercase tracking-wider text-white/85">
                  {figure.label}
                </div>
              </motion.div>
            ))}
          </div>
        </motion.section>

        {/* Authentication panel */}
        <motion.section
          {...enter(0.06)}
          className="ui-card flex flex-col justify-center p-6 shadow-3 sm:p-8"
        >
          <div className="mb-6">
            <div className="mb-4 flex items-center gap-3 lg:hidden">
              <WilayaLogo size="md" />
              <div className="text-xs font-bold text-muted">
                Direction de l&apos;Environnement · Wilaya 16
              </div>
            </div>
            <h1 className="font-display text-xl font-extrabold tracking-tight text-ink sm:text-2xl">
              {needsSetup ? t('firstSetupTitle') : t('loginTitle')}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              {needsSetup ? t('firstSetupSubtitle') : t('loginSubtitle')}
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-5 flex items-start gap-2.5 rounded-[var(--radius-control)] border border-ruby/25 bg-ruby/10 p-3 text-xs font-medium text-ruby"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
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
                  className="mb-1.5 block text-xs font-bold text-ink"
                >
                  {t('fullName')}
                </label>
                <input
                  id="setup-fullname"
                  type="text"
                  required
                  aria-invalid={Boolean(fieldErrors.fullName)}
                  value={fullName}
                  onChange={(e) => {
                    setFullName(e.target.value);
                    if (fieldErrors.fullName) {
                      setFieldErrors((prev) => ({ ...prev, fullName: undefined }));
                    }
                  }}
                  className={`${inputClass} ${
                    fieldErrors.fullName ? 'border-ruby focus:border-ruby' : ''
                  }`}
                />
                {fieldErrors.fullName && (
                  <p role="alert" className="mt-1 text-[11px] font-medium text-ruby">
                    {fieldErrors.fullName}
                  </p>
                )}
              </div>
            )}

            <div>
              <label
                htmlFor="login-username"
                className="mb-1.5 block text-xs font-bold text-ink"
              >
                {t('username')}
              </label>
              <div className="relative">
                <User
                  className="pointer-events-none absolute start-3 top-3.5 h-4 w-4 text-muted"
                  strokeWidth={1.75}
                />
                <input
                  id="login-username"
                  type="text"
                  required
                  autoComplete="username"
                  aria-invalid={Boolean(fieldErrors.username)}
                  placeholder="ex: admin ou scooter.centre"
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    if (fieldErrors.username) {
                      setFieldErrors((prev) => ({ ...prev, username: undefined }));
                    }
                  }}
                  className={`${inputClass} ps-10 ${
                    fieldErrors.username ? 'border-ruby focus:border-ruby' : ''
                  }`}
                />
              </div>
              {fieldErrors.username && (
                <p role="alert" className="mt-1 text-[11px] font-medium text-ruby">
                  {fieldErrors.username}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="mb-1.5 block text-xs font-bold text-ink"
              >
                {t('password')}
              </label>
              <div className="relative">
                <Lock
                  className="pointer-events-none absolute start-3 top-3.5 h-4 w-4 text-muted"
                  strokeWidth={1.75}
                />
                <input
                  id="login-password"
                  type={showPwd ? 'text' : 'password'}
                  required
                  aria-invalid={Boolean(fieldErrors.password)}
                  autoComplete={needsSetup ? 'new-password' : 'current-password'}
                  placeholder={
                    needsSetup
                      ? 'Min. 8 caractères (lettre + chiffre)'
                      : '••••••••'
                  }
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (fieldErrors.password) {
                      setFieldErrors((prev) => ({ ...prev, password: undefined }));
                    }
                  }}
                  className={`${inputClass} ps-10 pe-10 ${
                    fieldErrors.password ? 'border-ruby focus:border-ruby' : ''
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPwd((s) => !s)}
                  aria-label={
                    showPwd ? 'Masquer le mot de passe' : 'Afficher le mot de passe'
                  }
                  className="absolute end-2.5 top-2.5 inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-control)] text-muted hover:bg-canvas-soft hover:text-ink cursor-pointer"
                >
                  {showPwd ? (
                    <EyeOff className="h-4 w-4" strokeWidth={1.75} />
                  ) : (
                    <Eye className="h-4 w-4" strokeWidth={1.75} />
                  )}
                </button>
              </div>
              {fieldErrors.password && (
                <p role="alert" className="mt-1 text-[11px] font-medium text-ruby">
                  {fieldErrors.password}
                </p>
              )}
            </div>

            {needsSetup && (
              <label className="flex cursor-pointer items-start gap-2.5 rounded-[var(--radius-control)] border border-emerald/25 bg-emerald/10 p-3 text-xs text-ink">
                <input
                  type="checkbox"
                  checked={seedDemoTeam}
                  onChange={(e) => setSeedDemoTeam(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[var(--color-emerald)]"
                />
                <span>
                  <strong className="block font-bold text-emerald">
                    {t('seedDemoLabel')}
                  </strong>
                  <span className="mt-0.5 block text-muted">
                    {isAr
                      ? 'ينشئ الحسابات الأولية ويعرض كلمات المرور المؤقتة مرة واحدة فقط بعد الإنشاء.'
                      : 'Génère les comptes de démarrage et affiche leurs mots de passe temporaires une seule fois après création.'}
                  </span>
                </span>
              </label>
            )}

            <Button
              type="submit"
              variant="primary"
              disabled={submitting}
              className="w-full py-3 text-sm font-bold"
            >
              {submitting
                ? t('loading')
                : needsSetup
                  ? isAr
                    ? 'إنشاء حساب المدير والبدء'
                    : 'Créer le compte administrateur'
                  : isAr
                    ? 'الدخول إلى منصة التسيير'
                    : 'Accéder à mon espace de pilotage'}
            </Button>
          </form>

          <div className="mt-6 flex items-start gap-2.5 border-t border-line pt-4 text-[11px] leading-relaxed text-muted">
            <CheckCircle2
              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald"
              strokeWidth={1.75}
            />
            <span>
              {isAr
                ? 'جلسة مشفّرة عبر ملف ارتباط آمن · حماية مفعّلة ضد الرسائل المزعجة · نطاق صلاحيات محدّد بدقة حسب المقاطعة والبلدية.'
                : 'Session chiffrée par cookie sécurisé · Protection anti-spam active · Périmètre strict par circonscription et commune.'}
            </span>
          </div>
        </motion.section>
      </main>

      <footer className="mx-auto flex w-full max-w-6xl flex-col items-center justify-between gap-2 px-4 pb-6 text-center text-[11px] text-muted sm:flex-row sm:px-6 sm:text-start">
        <span>{t('appSubtitle')}</span>
        <nav
          aria-label={isAr ? 'معلومات قانونية' : 'Informations légales'}
          className="flex flex-wrap items-center justify-center gap-4"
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
            className="inline-flex items-center gap-1 font-semibold hover:text-primary"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-emerald" />
            <span>{isAr ? 'سياسة الخصوصية' : 'Politique de confidentialité'}</span>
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
            className="inline-flex items-center gap-1 font-semibold hover:text-primary"
          >
            <FileText className="h-3.5 w-3.5 text-primary" />
            <span>{isAr ? 'الشروط العامة' : 'Conditions générales'}</span>
          </a>
          {onOpenCookieSettings && (
            <button
              type="button"
              onClick={onOpenCookieSettings}
              className="inline-flex items-center gap-1 font-semibold hover:text-primary cursor-pointer"
            >
              <Cookie className="h-3.5 w-3.5 text-amber" />
              <span>
                {isAr ? 'ملفات تعريف الارتباط' : 'Gérer les cookies'}
              </span>
            </button>
          )}
        </nav>
      </footer>
    </div>
  );
};
