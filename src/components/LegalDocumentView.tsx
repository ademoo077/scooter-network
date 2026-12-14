import React from 'react';
import { ArrowLeft, Cookie, FileText, Globe, ShieldCheck } from 'lucide-react';
import { useI18n } from '../i18n';
import { WilayaLogo } from './WilayaLogo';

interface LegalDocumentViewProps {
  kind: 'privacy' | 'terms';
  onNavigateHome: () => void;
  onSwitchDoc: (next: 'privacy' | 'terms') => void;
  onOpenCookieSettings: () => void;
}

export const LegalDocumentView: React.FC<LegalDocumentViewProps> = ({
  kind,
  onNavigateHome,
  onSwitchDoc,
  onOpenCookieSettings,
}) => {
  const { lang, toggleLang } = useI18n();
  const isAr = lang === 'ar';
  const isPrivacy = kind === 'privacy';

  return (
    <div className="min-h-dvh bg-canvas text-ink">
      <header className="border-b border-line bg-surface/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between gap-3 px-4 sm:px-6">
          <button
            type="button"
            onClick={onNavigateHome}
            className="inline-flex items-center gap-2 text-xs font-bold text-primary hover:underline cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{isAr ? 'العودة إلى المنصة' : 'Retour à la plateforme'}</span>
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onSwitchDoc(isPrivacy ? 'terms' : 'privacy')}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-[var(--radius-control)] border border-line bg-surface px-3 text-xs font-semibold text-ink hover:bg-canvas-soft cursor-pointer"
            >
              {isPrivacy ? (
                <FileText className="h-3.5 w-3.5 text-primary" />
              ) : (
                <ShieldCheck className="h-3.5 w-3.5 text-emerald" />
              )}
              <span>
                {isPrivacy
                  ? isAr
                    ? 'الشروط العامة'
                    : 'Conditions générales'
                  : isAr
                    ? 'سياسة الخصوصية'
                    : 'Confidentialité'}
              </span>
            </button>
            <button
              type="button"
              onClick={toggleLang}
              aria-label="Français / العربية"
              className="inline-flex min-h-9 items-center gap-1 rounded-[var(--radius-control)] border border-line bg-surface px-2.5 text-xs font-semibold text-muted hover:text-primary cursor-pointer"
            >
              <Globe className="h-3.5 w-3.5 text-emerald" />
              <span>{lang === 'fr' ? 'العربية' : 'FR'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <article className="ui-card space-y-6 p-6 sm:p-8">
          <div className="flex items-center gap-3 border-b border-line pb-5">
            <WilayaLogo size="md" />
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-primary">
                Direction de l&apos;Environnement · Wilaya d&apos;Alger (16)
              </div>
              <h1 className="font-display mt-0.5 text-xl font-extrabold text-ink sm:text-2xl">
                {isPrivacy
                  ? isAr
                    ? 'سياسة الخصوصية وحماية البيانات'
                    : 'Politique de confidentialité & protection des données'
                  : isAr
                    ? 'الشروط العامة للاستخدام'
                    : "Conditions générales d'utilisation"}
              </h1>
            </div>
          </div>

          {isPrivacy ? (
            <div className="space-y-5 text-sm leading-relaxed text-ink">
              <section className="space-y-1.5">
                <h2 className="font-display text-base font-bold text-primary">
                  1. Responsable du traitement
                </h2>
                <p className="text-muted">
                  La plateforme Env Réseaux est administrée par la Cellule Technique de
                  Numérisation de la Direction de l&apos;Environnement — Wilaya d&apos;Alger
                  (16) pour le suivi opérationnel des anomalies environnementales et
                  la coordination des équipes terrain.
                </p>
              </section>
              <section className="space-y-1.5">
                <h2 className="font-display text-base font-bold text-primary">
                  2. Données collectées et finalités
                </h2>
                <p className="text-muted">
                  Les données traitées se limitent aux comptes habilités (identifiant,
                  rôle, périmètre territorial), aux signalements environnementaux
                  géolocalisés, aux photos avant/après intervention et aux journaux
                  de traçabilité nécessaires au service public.
                </p>
              </section>
              <section className="space-y-1.5">
                <h2 className="font-display text-base font-bold text-primary">
                  3. Cookies & mesure d&apos;audience interne
                </h2>
                <p className="text-muted">
                  La plateforme utilise un cookie de session chiffré indispensable à
                  l&apos;authentification. Sous réserve de votre consentement et du
                  respect du signal Do-Not-Track, des statistiques internes
                  anonymisées (empreinte journalière SHA-256 non réversible) sont
                  enregistrées sans aucun traceur publicitaire ou tiers.
                </p>
              </section>
              <section className="space-y-1.5">
                <h2 className="font-display text-base font-bold text-primary">
                  4. Sécurité, conservation et droits
                </h2>
                <p className="text-muted">
                  Les échanges sont chiffrés via HTTPS, les mots de passe sont
                  hachés et l&apos;accès est strictement cloisonné par circonscription
                  administrative et commune. Vous pouvez modifier vos préférences de
                  cookies à tout moment ou contacter l&apos;administration Wilaya 16.
                </p>
              </section>
            </div>
          ) : (
            <div className="space-y-5 text-sm leading-relaxed text-ink">
              <section className="space-y-1.5">
                <h2 className="font-display text-base font-bold text-primary">
                  1. Objet du service
                </h2>
                <p className="text-muted">
                  Env Réseaux est un outil institutionnel dédié au signalement, à la
                  qualification, au suivi de traitement et à la synthèse hebdomadaire
                  des anomalies environnementales sur les 57 communes et 14
                  circonscriptions administratives de la Wilaya d&apos;Alger.
                </p>
              </section>
              <section className="space-y-1.5">
                <h2 className="font-display text-base font-bold text-primary">
                  2. Accès et confidentialité des identifiants
                </h2>
                <p className="text-muted">
                  L&apos;accès aux espaces opérationnels est strictement réservé aux
                  agents habilités (inspecteurs scooter, chefs de section et
                  administrateurs). Chaque utilisateur est responsable de la
                  confidentialité de ses identifiants et de la véracité des constats
                  saisis.
                </p>
              </section>
              <section className="space-y-1.5">
                <h2 className="font-display text-base font-bold text-primary">
                  3. Preuves photographiques et géolocalisation
                </h2>
                <p className="text-muted">
                  Les photographies téléversées (avant/après) et les coordonnées GPS
                  doivent concerner exclusivement la voie publique et les points noirs
                  environnementaux dans le périmètre assigné.
                </p>
              </section>
              <section className="space-y-1.5">
                <h2 className="font-display text-base font-bold text-primary">
                  4. Disponibilité & journalisation
                </h2>
                <p className="text-muted">
                  Les actions critiques font l&apos;objet d&apos;une journalisation d&apos;audit
                  sécurisée afin de garantir la traçabilité administrative des
                  interventions et validations.
                </p>
              </section>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5 text-xs">
            <button
              type="button"
              onClick={onOpenCookieSettings}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-[var(--radius-control)] border border-line bg-canvas-soft px-3 font-semibold text-ink hover:bg-surface cursor-pointer"
            >
              <Cookie className="h-3.5 w-3.5 text-amber" />
              <span>{isAr ? 'إدارة ملفات الارتباط' : 'Gérer mes choix cookies'}</span>
            </button>
            <button
              type="button"
              onClick={onNavigateHome}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-[var(--radius-control)] bg-primary px-4 font-bold text-white hover:brightness-110 cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>{isAr ? 'العودة للرئيسية' : "Accéder à l'accueil"}</span>
            </button>
          </div>
        </article>
      </main>
    </div>
  );
};
