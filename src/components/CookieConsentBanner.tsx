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
      aria-label={isAr ? 'تفضيلات ملفات الارتباط' : 'Gestion des cookies et confidentialité'}
      className="no-print fixed inset-x-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-[1350] mx-auto max-w-2xl rounded-2xl border border-line bg-surface p-4 text-ink shadow-4 lg:bottom-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber/10 text-amber">
            <Cookie className="h-4 w-4" />
          </div>
          <div className="space-y-1 text-xs">
            <h2 className="font-display text-sm font-extrabold text-ink">
              {isAr
                ? 'ملفات الارتباط وقياس الحضور الداخلي'
                : 'Cookies & mesure d’audience interne'}
            </h2>
            <p className="leading-relaxed text-muted">
              {isAr
                ? 'نستخدم ملفات ارتباط تقنية ضرورية لتشغيل الجلسة الآمنة، وقياس حضور داخلي مجهول الهوية دون أي متتبع خارجي.'
                : 'Nous utilisons des cookies techniques essentiels à votre session sécurisée ainsi qu’une mesure d’audience interne anonymisée, sans aucun traceur tiers.'}{' '}
              <button
                type="button"
                onClick={onOpenPrivacy}
                className="font-bold text-primary underline underline-offset-2 hover:text-primary-bright cursor-pointer"
              >
                {isAr ? 'سياسة الخصوصية' : 'En savoir plus'}
              </button>
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label={isAr ? 'إغلاق' : 'Fermer le bandeau cookies'}
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-canvas-soft hover:text-ink cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {customizeOpen && (
        <div className="mt-3 space-y-2 rounded-xl border border-line bg-canvas-soft p-3 text-xs">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="font-bold text-ink flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald" />
                <span>{isAr ? 'ملفات تقنية ضرورية' : 'Cookies techniques essentiels'}</span>
              </div>
              <div className="text-[11px] text-muted">
                {isAr
                  ? 'المصادقة، حماية CSRF، والوضع دون اتصال.'
                  : 'Authentification, protection CSRF et synchronisation hors ligne.'}
              </div>
            </div>
            <span className="rounded bg-emerald/10 px-2 py-0.5 text-[10px] font-bold text-emerald">
              {isAr ? 'إجباري' : 'Toujours actif'}
            </span>
          </div>

          <label className="flex cursor-pointer items-center justify-between gap-3 border-t border-line pt-2">
            <div>
              <div className="font-bold text-ink">
                {isAr ? 'قياس الحضور الداخلي' : 'Mesure d’audience interne'}
              </div>
              <div className="text-[11px] text-muted">
                {isAr
                  ? 'إحصائيات مجهولة لتحسين سرعة واستخدام المنصة.'
                  : 'Statistiques anonymisées sur le serveur de la Wilaya uniquement.'}
              </div>
            </div>
            <input
              type="checkbox"
              checked={analyticsEnabled}
              onChange={(e) => setAnalyticsEnabled(e.target.checked)}
              className="h-4 w-4 accent-[var(--color-primary)]"
            />
          </label>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => setCustomizeOpen((v) => !v)}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-[var(--radius-control)] border border-line bg-canvas-soft px-3 text-xs font-semibold text-ink hover:bg-surface cursor-pointer"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          <span>{isAr ? 'تخصيص' : 'Personnaliser'}</span>
        </button>
        <button
          type="button"
          onClick={() => onSave(saveConsentPreference('rejected', false))}
          className="inline-flex min-h-9 items-center rounded-[var(--radius-control)] border border-line bg-surface px-3 text-xs font-semibold text-muted hover:bg-canvas-soft hover:text-ink cursor-pointer"
        >
          {isAr ? 'رفض الكل' : 'Refuser'}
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
