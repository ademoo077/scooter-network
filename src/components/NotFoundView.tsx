import React from 'react';
import { ArrowLeft, Compass, FileText, ShieldCheck } from 'lucide-react';
import { useI18n } from '../i18n';
import { WilayaLogo } from './WilayaLogo';

interface NotFoundViewProps {
  requestedPath: string;
  onNavigateHome: () => void;
  onNavigateLegal: (kind: 'privacy' | 'terms') => void;
}

export const NotFoundView: React.FC<NotFoundViewProps> = ({
  requestedPath,
  onNavigateHome,
  onNavigateLegal,
}) => {
  const { lang } = useI18n();
  const isAr = lang === 'ar';

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-canvas px-4 py-10 text-center text-ink">
      <div className="ui-card max-w-md space-y-5 p-6 shadow-3 sm:p-8">
        <div className="mx-auto flex items-center justify-center gap-3">
          <WilayaLogo size="md" />
          <span className="font-mono-tabular rounded-xl bg-primary/10 px-3 py-1 text-lg font-extrabold text-primary">
            404
          </span>
        </div>

        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber">
            <Compass className="h-3.5 w-3.5" />
            <span>{isAr ? 'صفحة غير موجودة' : 'Page introuvable'}</span>
          </div>
          <h1 className="font-display text-xl font-extrabold text-ink">
            {isAr
              ? 'العنوان المطلوب غير متوفر'
              : "Cette page n'existe pas sur la plateforme"}
          </h1>
          <p className="text-xs leading-relaxed text-muted">
            {isAr ? 'المسار المطلوب:' : 'Chemin demandé :'}{' '}
            <code className="rounded bg-canvas-soft px-1.5 py-0.5 font-mono text-[11px] text-ink">
              {requestedPath}
            </code>
          </p>
        </div>

        <button
          type="button"
          onClick={onNavigateHome}
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-[var(--radius-control)] bg-primary px-4 text-sm font-bold text-white shadow-sm hover:brightness-110 cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
          <span>{isAr ? 'العودة إلى الصفحة الرئيسية' : "Retourner à l'accueil"}</span>
        </button>

        <div className="flex flex-wrap items-center justify-center gap-4 border-t border-line pt-4 text-xs text-muted">
          <button
            type="button"
            onClick={() => onNavigateLegal('privacy')}
            className="inline-flex items-center gap-1 font-semibold hover:text-primary cursor-pointer"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-emerald" />
            <span>{isAr ? 'سياسة الخصوصية' : 'Confidentialité'}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigateLegal('terms')}
            className="inline-flex items-center gap-1 font-semibold hover:text-primary cursor-pointer"
          >
            <FileText className="h-3.5 w-3.5 text-primary" />
            <span>{isAr ? 'الشروط العامة' : 'Conditions générales'}</span>
          </button>
        </div>
      </div>
    </main>
  );
};
