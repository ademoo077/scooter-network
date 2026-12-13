import React from 'react';
import { ArrowLeft, Compass, FileText, ShieldCheck } from 'lucide-react';
import { useI18n } from '../i18n';
import { WilayaLogo } from './WilayaLogo';
import { Button } from './ui';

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
    <div className="min-h-dvh flex flex-col bg-canvas text-ink">
      <header className="border-b border-line bg-surface/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between gap-4 px-4 sm:px-6">
          <button
            type="button"
            onClick={onNavigateHome}
            className="flex items-center gap-2.5 cursor-pointer whitespace-nowrap"
          >
            <WilayaLogo size="sm" />
            <span className="font-display text-sm font-extrabold text-ink">
              Env Réseaux · Wilaya 16
            </span>
          </button>
          <Button type="button" variant="primary" onClick={onNavigateHome}>
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{isAr ? 'العودة إلى المنصة' : 'Retour à l’accueil'}</span>
          </Button>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-2xl flex-1 items-center px-4 py-12 sm:px-6">
        <section className="ui-card w-full p-6 sm:p-10 text-center">
          <div className="mx-auto mb-5 inline-flex h-14 w-14 items-center justify-center rounded-2xl border border-line bg-canvas-soft text-primary">
            <Compass className="h-7 w-7" strokeWidth={1.75} />
          </div>

          <p className="font-mono-tabular text-xs font-bold uppercase tracking-[0.2em] text-primary">
            {isAr ? 'خطأ 404 · صفحة غير موجودة' : 'Erreur 404 · Page introuvable'}
          </p>

          <h1 className="font-display mt-3 text-2xl font-extrabold tracking-tight text-ink sm:text-3xl [text-wrap:balance]">
            {isAr
              ? 'تعذّر العثور على الصفحة المطلوبة'
              : 'Cette page n’existe pas ou a été déplacée'}
          </h1>

          <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-muted">
            {isAr
              ? 'المسار المطلوب غير متوفر على منصة ولاية الجزائر (16). يمكنك العودة مباشرة إلى واجهة التسيير أو الاطلاع على الوثائق القانونية.'
              : "L'adresse demandée ne correspond à aucune vue de la plateforme Wilaya d'Alger (16)."}
          </p>

          <div className="mx-auto mt-4 inline-block max-w-full truncate rounded-[var(--radius-control)] border border-line bg-canvas-soft px-3 py-1.5 font-mono-tabular text-xs text-muted">
            {requestedPath}
          </div>

          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            <Button
              type="button"
              variant="primary"
              onClick={onNavigateHome}
              className="px-5 py-2.5 text-sm"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>
                {isAr ? 'العودة إلى الصفحة الرئيسية' : 'Revenir à la plateforme'}
              </span>
            </Button>
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-5 border-t border-line pt-5 text-xs text-muted">
            <button
              type="button"
              onClick={() => onNavigateLegal('privacy')}
              className="inline-flex items-center gap-1.5 font-semibold hover:text-primary cursor-pointer"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-emerald" />
              <span>{isAr ? 'سياسة الخصوصية' : 'Politique de confidentialité'}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateLegal('terms')}
              className="inline-flex items-center gap-1.5 font-semibold hover:text-primary cursor-pointer"
            >
              <FileText className="h-3.5 w-3.5 text-primary" />
              <span>{isAr ? 'الشروط العامة' : 'Conditions générales'}</span>
            </button>
          </div>
        </section>
      </main>
    </div>
  );
};
