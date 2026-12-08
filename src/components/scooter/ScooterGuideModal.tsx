import React from 'react';
import {
  Camera,
  CheckCircle2,
  MapPin,
  Navigation,
  ShieldCheck,
  WifiOff,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n';

interface ScooterGuideModalProps {
  open: boolean;
  onClose: () => void;
}

export const ScooterGuideModal: React.FC<ScooterGuideModalProps> = ({
  open,
  onClose,
}) => {
  const { lang } = useI18n();
  if (!open) return null;

  const isAr = lang === 'ar';

  const steps = isAr
    ? [
        {
          num: '1',
          icon: Navigation,
          tone: 'bg-primary/10 text-primary',
          title: 'توجّه إلى الموقع',
          desc: 'اضغط على "المسار" لفتح الخريطة والوصول إلى النقطة الأقرب إليك.',
        },
        {
          num: '2',
          icon: Camera,
          tone: 'bg-amber/12 text-amber',
          title: 'صوّر قبل المعالجة (المرحلة 1)',
          desc: 'للبلاغات الجديدة أو الميدانية: خذ صورة واضحة وحدد الموقع بـ GPS ثم أرسل.',
        },
        {
          num: '3',
          icon: CheckCircle2,
          tone: 'bg-emerald/12 text-emerald',
          title: 'صوّر بعد التنظيف (المرحلة 2)',
          desc: 'بعد انتهاء الأشغال، التقط صورة "بعد"، اختر جملة جاهزة واضغط إنهاء.',
        },
      ]
    : [
        {
          num: '1',
          icon: Navigation,
          tone: 'bg-primary/10 text-primary',
          title: 'Aller sur place (GPS)',
          desc: 'Appuyez sur « Y aller » pour ouvrir l’itinéraire sur votre téléphone jusqu’au point.',
        },
        {
          num: '2',
          icon: Camera,
          tone: 'bg-amber/12 text-amber',
          title: 'Photo AVANT sur place (Étape 1)',
          desc: 'Pour les dossiers jaunes : prenez la photo AVANT, touchez « Ma position GPS » et validez.',
        },
        {
          num: '3',
          icon: CheckCircle2,
          tone: 'bg-emerald/12 text-emerald',
          title: 'Photo APRÈS nettoyage (Étape 2)',
          desc: 'Une fois le site propre : prenez la photo APRÈS, touchez une phrase rapide et envoyez.',
        },
      ];

  return (
    <div
      className="fixed inset-0 z-[1200] flex items-end justify-center bg-ink/55 backdrop-blur-sm sm:items-center sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90dvh] w-full max-w-lg flex-col rounded-t-3xl bg-surface shadow-4 sm:rounded-2xl">
        <div className="border-b border-line px-5 pt-3 pb-3">
          <div className="mx-auto mb-2.5 h-1.5 w-10 rounded-full bg-line sm:hidden" />
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-extrabold text-ink">
                {isAr ? 'دليل الاستعمال السريع' : 'Comment utiliser l’application ?'}
              </h2>
              <p className="text-xs text-muted">
                {isAr
                  ? '3 خطوات بسيطة للعمل الميداني بالدراجة'
                  : 'Guide simple en 3 étapes · français & عربية'}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={isAr ? 'إغلاق' : 'Fermer'}
              className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-line bg-canvas-soft text-ink hover:bg-surface cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
          {steps.map((step) => {
            const Icon = step.icon;
            return (
              <div
                key={step.num}
                className="flex items-start gap-3.5 rounded-2xl border border-line bg-canvas-soft p-3.5"
              >
                <div
                  className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl font-display text-lg font-extrabold ${step.tone}`}
                >
                  <Icon className="h-6 w-6" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-extrabold text-ink">
                    {step.num}. {step.title}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-muted">
                    {step.desc}
                  </p>
                </div>
              </div>
            );
          })}

          <div className="grid gap-2.5 sm:grid-cols-2">
            <div className="flex items-start gap-2.5 rounded-2xl border border-amber/30 bg-amber/10 p-3">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-amber" />
              <div className="text-xs">
                <div className="font-extrabold text-ink">
                  {isAr ? 'السلامة أولاً' : 'Sécurité route'}
                </div>
                <p className="mt-0.5 text-[11px] text-muted">
                  {isAr
                    ? 'توقف دائماً على جانب الطريق قبل استعمال الهاتف.'
                    : 'Arrêtez toujours le scooter avant de prendre une photo.'}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2.5 rounded-2xl border border-primary/25 bg-primary/8 p-3">
              <WifiOff className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
              <div className="text-xs">
                <div className="font-extrabold text-ink">
                  {isAr ? 'بدون أنترنت؟ لا مشكلة' : 'Pas de réseau ?'}
                </div>
                <p className="mt-0.5 text-[11px] text-muted">
                  {isAr
                    ? 'يتم حفظ عملك تلقائياً وإرساله عند عودة الإشارة.'
                    : 'Vos photos restent gardées et partent dès que le réseau revient.'}
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-2xl border border-line bg-surface px-3.5 py-3 text-xs text-muted">
            <MapPin className="h-4 w-4 shrink-0 text-emerald" />
            <span>
              {isAr
                ? 'نصيحة: فعّل زر "تكبير النص / وضع الشمس" في حسابك لوضوح أفضل في الخارج.'
                : 'Astuce : activez « Mode Soleil / Gros Boutons » dans Profil pour lire facilement dehors.'}
            </span>
          </div>
        </div>

        <div className="border-t border-line px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={onClose}
            className="flex min-h-12 w-full items-center justify-center rounded-xl bg-primary px-4 text-sm font-bold text-white hover:brightness-110 cursor-pointer"
          >
            {isAr ? 'فهمت، لنبدأ' : 'Compris, fermer le guide'}
          </button>
        </div>
      </div>
    </div>
  );
};
