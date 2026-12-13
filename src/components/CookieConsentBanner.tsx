import React, { useState } from 'react';
import { Cookie, SlidersHorizontal, X } from 'lucide-react';
import { useI18n } from '../i18n';
import {
  CookieConsentPreference,
  saveConsentPreference,
} from '../utils/consentAndAnalytics';

interface CookieConsentBannerProps {
  open: boolean;
  initialAnalytics: boolean;
  onSave: (pref: CookieConsentPreference) => void;
  onDismiss: () => void;
  onOpenPrivacy: () => void;
}

export const CookieConsentBanner: React.FC<CookieConsentBannerProps> = ({
  open,
  initialAnalytics,
  onSave,
  onDismiss,
  onOpenPrivacy,
}) => {
  const { lang } = useI18n();
  const isAr = lang === 'ar';
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [analyticsEnabled, setAnalyticsEnabled] = useState(initialAnalytics);

  if (!open) return null;

  const acceptAll = () => {
    onSave(saveConsentPreference('accepted', true));
  };

  const acceptEssentialOnly = () => {
    onSave(saveConsentPreference('rejected', false));
  };

  const saveCustom = () => {
    onSave(saveConsentPreference('custom', analyticsEnabled));
    setCustomizeOpen(false);
  };

  return (
    <aside
      role="dialog"
      aria-label={isAr ? 'تفضيلات ملفات الارتباط' : 'Gestion des cookies'}
      className="no-print fixed inset-x-3 bottom-16 sm:bottom-4 z-[1200] mx-auto max-w-3xl rounded-[var(--radius-card)] border border-line bg-surface p-3.5 sm:p-4 shadow-4"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2.5 min-w-0">
          <Cookie
            className="mt-0.5 h-4 w-4 shrink-0 text-primary"
            strokeWidth={1.75}
          />
          <div className="min-w-0 text-xs leading-relaxed text-ink">
            <p className="font-bold">
              {isAr
                ? 'ملفات الارتباط والخصوصية'
                : 'Cookies essentiels & mesure d’audience interne'}
            </p>
            <p className="mt-0.5 text-muted">
              {isAr
                ? 'نستعمل ملف ارتباط أمني للجلسة، وقياس جمهور داخلي بدون متتبّع خارجي بعد موافقتكم.'
                : 'Un cookie sécurisé maintient votre session. Avec votre accord, une mesure d’audience interne sans traceur tiers améliore la plateforme.'}{' '}
              <button
                type="button"
                onClick={onOpenPrivacy}
                className="font-semibold text-primary underline underline-offset-2 hover:text-primary-bright cursor-pointer"
              >
                {isAr ? 'سياسة الخصوصية' : 'En savoir plus'}
              </button>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setCustomizeOpen((v) => !v)}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-[var(--radius-control)] border border-line bg-canvas-soft px-3 py-1.5 text-xs font-semibold text-ink hover:bg-canvas cursor-pointer whitespace-nowrap"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>{isAr ? 'تخصيص' : 'Personnaliser'}</span>
          </button>
          <button
            type="button"
            onClick={acceptEssentialOnly}
            className="inline-flex min-h-9 items-center rounded-[var(--radius-control)] border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:bg-canvas-soft cursor-pointer whitespace-nowrap"
          >
            {isAr ? 'الأساسية فقط' : 'Essentiels'}
          </button>
          <button
            type="button"
            onClick={acceptAll}
            className="inline-flex min-h-9 items-center rounded-[var(--radius-control)] bg-primary-solid px-3.5 py-1.5 text-xs font-bold text-white hover:bg-primary-solid-bright cursor-pointer whitespace-nowrap"
          >
            {isAr ? 'قبول الكل' : 'Tout accepter'}
          </button>
          <button
            type="button"
            onClick={onDismiss}
            aria-label={isAr ? 'إغلاق' : 'Fermer'}
            className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-control)] text-muted hover:bg-canvas-soft hover:text-ink cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {customizeOpen && (
        <div className="mt-3 space-y-2.5 border-t border-line pt-3 text-xs">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="font-bold text-ink">
                {isAr ? 'جلسة الأمان (إلزامي)' : 'Session sécurisée (obligatoire)'}
              </div>
              <div className="text-[11px] text-muted">
                {isAr
                  ? 'مطلوب لتسجيل الدخول وحفظ تفضيلات اللغة والمظهر.'
                  : 'Indispensable à l’authentification et à la sécurité CSRF.'}
              </div>
            </div>
            <span className="font-semibold text-emerald whitespace-nowrap">
              {isAr ? 'مفعّل دائماً' : 'Toujours actif'}
            </span>
          </div>

          <label className="flex cursor-pointer items-center justify-between gap-3">
            <div>
              <div className="font-bold text-ink">
                {isAr
                  ? 'قياس الجمهور الداخلي (بدون طرف ثالث)'
                  : 'Mesure d’audience interne (sans traceur tiers)'}
              </div>
              <div className="text-[11px] text-muted">
                {isAr
                  ? 'إحصائيات مجمعة بدون تخزين عنوان IP.'
                  : 'Statistiques anonymisées sur le serveur Wilaya, sans publicité ni partage externe.'}
              </div>
            </div>
            <input
              type="checkbox"
              checked={analyticsEnabled}
              onChange={(e) => setAnalyticsEnabled(e.target.checked)}
              className="h-4 w-4 accent-[var(--color-primary)]"
            />
          </label>

          <div className="flex justify-end pt-1">
            <button
              type="button"
              onClick={saveCustom}
              className="inline-flex min-h-9 items-center rounded-[var(--radius-control)] bg-primary-solid px-3.5 py-1.5 text-xs font-bold text-white hover:bg-primary-solid-bright cursor-pointer"
            >
              {isAr ? 'حفظ التفضيلات' : 'Enregistrer mes choix'}
            </button>
          </div>
        </div>
      )}
    </aside>
  );
};
