import React, { useEffect, useState } from 'react';
import { Cookie, ShieldCheck, SlidersHorizontal, X } from 'lucide-react';
import { useI18n } from '../i18n';
import {
  CookieConsentPreference,
  saveConsentPreference,
} from '../utils/consentAndAnalytics';

interface CookieConsentBannerProps {
  open: boolean;
  initialAnalytics?: boolean;
  onSave: (pref: CookieConsentPreference) => void;
  onDismiss: () => void;
  onOpenPrivacy: () => void;
}

export const CookieConsentBanner: React.FC<CookieConsentBannerProps> = ({
  open,
  initialAnalytics = true,
  onSave,
  onDismiss,
  onOpenPrivacy,
}) => {
  const { lang } = useI18n();
  const isAr = lang === 'ar';
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [analyticsEnabled, setAnalyticsEnabled] = useState(initialAnalytics);

  useEffect(() => {
    setAnalyticsEnabled(initialAnalytics);
  }, [initialAnalytics, open]);

  if (!open) return null;

  return (
    <aside
      role="dialog"
      aria-modal="false"
      aria-label={
        isAr
          ? 'إعدادات ملفات تعريف الارتباط والخصوصية'
          : 'Gestion des cookies et confidentialité'
      }
      className="no-print fixed inset-x-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-[1350] mx-auto max-w-2xl rounded-2xl border border-line bg-surface p-3 text-ink shadow-4 sm:p-4 lg:bottom-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="mt-0.5 hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber/10 text-amber sm:flex">
            <Cookie className="h-4.5 w-4.5" />
          </div>
          <div className="space-y-1.5 text-start">
            <h2 className="hidden font-display text-sm font-extrabold text-ink sm:block sm:text-[15px]">
              {isAr
                ? 'ملفات تعريف الارتباط وقياس الاستخدام الداخلي'
                : 'Cookies & mesure d’audience interne'}
            </h2>
            <p
              className={`text-muted ${
                isAr ? 'text-[13px] leading-7' : 'text-xs leading-relaxed'
              }`}
            >
              <span className="sm:hidden">
                {isAr
                  ? 'ملفات تقنية ضرورية وقياس داخلي مجهول الهوية، دون متتبعات خارجية.'
                  : 'Cookies essentiels et mesure interne anonyme, sans traceur tiers.'}
              </span>
              <span className="hidden sm:inline">
                {isAr
                  ? 'تستخدم هذه المنصة ملفات تعريف ارتباط تقنية ضرورية لتأمين جلسة الدخول، بالإضافة إلى قياس داخلي مجهول الهوية للاستخدام دون أي إعلانات أو متتبعات خارجية.'
                  : 'Nous utilisons des cookies techniques essentiels à votre session sécurisée ainsi qu’une mesure d’audience interne anonymisée, sans aucun traceur tiers.'}
              </span>{' '}
              <button
                type="button"
                onClick={onOpenPrivacy}
                className="font-bold text-primary underline underline-offset-4 hover:text-primary-bright cursor-pointer"
              >
                {isAr ? 'التفاصيل' : 'En savoir plus'}
              </button>
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label={isAr ? 'إغلاق شريط ملفات تعريف الارتباط' : 'Fermer le bandeau cookies'}
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-canvas-soft hover:text-ink cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {customizeOpen && (
        <div className="mt-3 space-y-2.5 rounded-xl border border-line bg-canvas-soft p-3.5 text-start">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-0.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-ink sm:text-[13px]">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald" />
                <span>
                  {isAr ? 'ملفات تقنية ضرورية' : 'Cookies techniques essentiels'}
                </span>
              </div>
              <div
                className={`text-muted ${
                  isAr ? 'text-xs leading-6' : 'text-[11px] leading-relaxed'
                }`}
              >
                {isAr
                  ? 'تأمين جلسة الدخول، الحماية من الطلبات غير المصرّح بها (CSRF)، ودعم المزامنة دون اتصال.'
                  : 'Authentification, protection CSRF et synchronisation hors ligne.'}
              </div>
            </div>
            <span className="shrink-0 rounded bg-emerald/10 px-2 py-0.5 text-[11px] font-bold text-emerald">
              {isAr ? 'مفعّلة دائماً' : 'Toujours actif'}
            </span>
          </div>

          <label className="flex cursor-pointer items-start justify-between gap-3 border-t border-line pt-2.5">
            <div className="space-y-0.5">
              <div className="text-xs font-bold text-ink sm:text-[13px]">
                {isAr
                  ? 'قياس الاستخدام الداخلي (مجهول الهوية)'
                  : 'Mesure d’audience interne'}
              </div>
              <div
                className={`text-muted ${
                  isAr ? 'text-xs leading-6' : 'text-[11px] leading-relaxed'
                }`}
              >
                {isAr
                  ? 'إحصائيات داخلية مشفّرة يومياً (SHA-256) لتحسين الأداء، تُحفظ حصرياً على خادم ولاية الجزائر.'
                  : 'Statistiques anonymisées sur le serveur de la Wilaya uniquement.'}
              </div>
            </div>
            <input
              type="checkbox"
              checked={analyticsEnabled}
              onChange={(e) => setAnalyticsEnabled(e.target.checked)}
              className="mt-1 h-4 w-4 shrink-0 accent-[var(--color-primary)]"
            />
          </label>
        </div>
      )}

      <div className="mt-2.5 flex flex-wrap items-center justify-end gap-2 sm:mt-3.5">
        <button
          type="button"
          onClick={() => setCustomizeOpen((v) => !v)}
          aria-label={isAr ? 'تخصيص' : 'Personnaliser'}
          aria-expanded={customizeOpen}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-[var(--radius-control)] border border-line bg-canvas-soft px-3 text-xs font-semibold text-ink hover:bg-surface cursor-pointer"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">{isAr ? 'تخصيص' : 'Personnaliser'}</span>
        </button>
        <button
          type="button"
          onClick={() => onSave(saveConsentPreference('rejected', false))}
          className="inline-flex min-h-9 items-center rounded-[var(--radius-control)] border border-line bg-surface px-3 text-xs font-semibold text-muted hover:bg-canvas-soft hover:text-ink cursor-pointer"
        >
          {isAr ? 'رفض الاختيارية' : 'Refuser'}
        </button>
        {customizeOpen ? (
          <button
            type="button"
            onClick={() =>
              onSave(saveConsentPreference('custom', analyticsEnabled))
            }
            className="inline-flex min-h-9 items-center rounded-[var(--radius-control)] bg-primary px-3.5 text-xs font-bold text-white hover:brightness-110 cursor-pointer"
          >
            {isAr ? 'حفظ التفضيلات' : 'Enregistrer mes choix'}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onSave(saveConsentPreference('accepted', true))}
            className="inline-flex min-h-9 items-center rounded-[var(--radius-control)] bg-primary px-3.5 text-xs font-bold text-white hover:brightness-110 cursor-pointer"
          >
            {isAr ? 'قبول الكل' : 'Tout accepter'}
          </button>
        )}
      </div>
    </aside>
  );
};
