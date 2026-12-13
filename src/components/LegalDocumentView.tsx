import React from 'react';
import { ArrowLeft, Cookie, FileText, Globe, ShieldCheck } from 'lucide-react';
import { useI18n } from '../i18n';
import { WilayaLogo } from './WilayaLogo';
import { Button } from './ui';

export type LegalDocKind = 'privacy' | 'terms';

interface LegalDocumentViewProps {
  kind: LegalDocKind;
  onNavigateHome: () => void;
  onSwitchDoc: (next: LegalDocKind) => void;
  onOpenCookieSettings: () => void;
}

const PRIVACY_SECTIONS_FR = [
  {
    num: '01',
    title: 'Responsable de traitement & finalité',
    body: "La plateforme Env Réseaux — Wilaya d'Alger (16) est exploitée par la Cellule Technique de Numérisation et la Direction de l'Environnement pour le recensement, la géolocalisation, le traitement terrain et le suivi statistique des anomalies environnementales sur les 14 circonscriptions administratives et 57 communes.",
  },
  {
    num: '02',
    title: 'Données collectées',
    body: "Seules les données strictement nécessaires à la mission de service public sont traitées : identifiant professionnel, nom complet, rôle, périmètre d'affectation, téléphone de service éventuel, photographies de signalement avant/après intervention, coordonnées GPS des points noirs, journal d'audit des actions et mesure d'audience interne anonymisée.",
  },
  {
    num: '03',
    title: 'Cookies & stockage local',
    body: "Un cookie de session sécurisé (wilaya_session, HttpOnly, SameSite) est utilisé exclusivement pour maintenir l'authentification des agents. La mesure d'audience interne sans traceur tiers n'est activée qu'après votre consentement explicite via le bandeau cookies et ne stocke jamais d'adresse IP en clair.",
  },
  {
    num: '04',
    title: 'Durée de conservation & sécurité',
    body: "Les dossiers d'anomalies et journaux d'audit sont conservés conformément aux obligations administratives de traçabilité. Les mots de passe sont hachés via bcrypt côté serveur, les échanges sont chiffrés par HTTPS/TLS en production et aucune clé secrète n'est exposée côté navigateur.",
  },
  {
    num: '05',
    title: 'Vos droits & gestion du consentement',
    body: "Tout agent ou utilisateur peut demander la rectification de ses informations de profil auprès de l'administration Wilaya, révoquer ses sessions actives ou modifier ses choix relatifs à la mesure d'audience à tout moment depuis le lien « Gérer les cookies ».",
  },
];

const TERMS_SECTIONS_FR = [
  {
    num: '01',
    title: 'Objet de la plateforme',
    body: "Les présentes conditions générales encadrent l'accès et l'utilisation de la plateforme Env Réseaux · Wilaya d'Alger (16), destinée à la coordination entre inspecteurs terrain, chefs de section, EPIC partenaires et administration centrale.",
  },
  {
    num: '02',
    title: 'Accès, comptes et périmètres',
    body: "L'accès aux espaces de travail requiert un compte nominatif attribué par l'administrateur. Chaque utilisateur s'engage à préserver la confidentialité de ses identifiants, à remplacer tout mot de passe temporaire dès la première connexion et à opérer strictement dans son périmètre géographique autorisé.",
  },
  {
    num: '03',
    title: 'Qualité et authenticité des signalements',
    body: "Les signalements, photographies avant/après et relevés GPS transmis via la plateforme doivent correspondre à des constats réels de terrain ou de veille citoyenne vérifiée. Toute saisie abusive, automatisée ou mensongère est journalisée et bloquée par les mécanismes anti-spam.",
  },
  {
    num: '04',
    title: 'Disponibilité et mode hors ligne',
    body: "L'application intègre une file d'attente hors ligne permettant aux équipes terrain de poursuivre leurs constats en zone sans couverture réseau ; la synchronisation s'effectue automatiquement dès le rétablissement de la connexion.",
  },
  {
    num: '05',
    title: 'Propriété institutionnelle',
    body: "L'ensemble des référentiels, synthèses A4/A5, cartes et données agrégées produits par la plateforme relève de l'usage opérationnel de la Wilaya d'Alger (16).",
  },
];

const PRIVACY_SECTIONS_AR = [
  {
    num: '01',
    title: 'المسؤول عن المعالجة والغرض منها',
    body: 'تُشغَّل منصة Env Réseaux · ولاية الجزائر (16) من طرف الخلية التقنية للرقمنة ومديرية البيئة قصد إحصاء الاختلالات البيئية وتحديد مواقعها الجغرافية ومعالجتها ميدانياً وإعداد الحوصلة الإحصائية عبر 14 مقاطعة إدارية و57 بلدية.',
  },
  {
    num: '02',
    title: 'البيانات التي تتم معالجتها',
    body: 'تُجمع فقط البيانات الضرورية لأداء المهام: اسم المستخدم المهني، الاسم الكامل، الدور والصلاحيات، نطاق البلديات، صور المعاينة قبل وبعد التدخل، الإحداثيات الجغرافية للنقاط السوداء، سجل التدقيق وقياس الجمهور الداخلي المجهول الهوية.',
  },
  {
    num: '03',
    title: 'ملفات تعريف الارتباط والتخزين المحلي',
    body: 'يُستعمل ملف ارتباط أمني للجلسة (wilaya_session) حصرياً لتأمين تسجيل الدخول. ولا يُفعَّل قياس الجمهور الداخلي (بدون أي متتبّع خارجي) إلا بعد موافقتك الصريحة، ولا يتم تخزين عنوان IP بشكل صريح أبداً.',
  },
  {
    num: '04',
    title: 'مدة الحفظ وأمن المعلومات',
    body: 'يتم تشفير كلمات المرور عبر خوارزمية bcrypt على الخادم، وتأمين الاتصالات عبر HTTPS في بيئة الإنتاج دون كشف أي مفاتيح سرية في المتصفح.',
  },
];

const TERMS_SECTIONS_AR = [
  {
    num: '01',
    title: 'موضوع المنصة',
    body: 'تحدد هذه الشروط العامة قواعد الولوج واستعمال منصة Env Réseaux · ولاية الجزائر (16) المخصصة للتنسيق بين المفتشين الميدانيين ورؤساء الأقسام والمؤسسات العمومية والإدارة المركزية.',
  },
  {
    num: '02',
    title: 'الحسابات والصلاحيات',
    body: 'يستلزم الولوج حساباً شخصياً يُسلَّم من الإدارة. يلتزم كل مستخدم بالحفاظ على سرية كلمة المرور وتغيير كلمة المرور المؤقتة عند أول دخول والعمل ضمن النطاق الجغرافي المخوّل له.',
  },
  {
    num: '03',
    title: 'مصداقية التبليغات وحماية المنصة',
    body: 'يجب أن تعكس التبليغات والصور المرفقة معطيات ميدانية حقيقية. يخضع كل إدخال آلي أو متكرر للحماية ضد الرسائل المزعجة والتدقيق الأمني.',
  },
];

export const LegalDocumentView: React.FC<LegalDocumentViewProps> = ({
  kind,
  onNavigateHome,
  onSwitchDoc,
  onOpenCookieSettings,
}) => {
  const { lang, toggleLang } = useI18n();
  const isAr = lang === 'ar';
  const isPrivacy = kind === 'privacy';

  const sections = isAr
    ? isPrivacy
      ? PRIVACY_SECTIONS_AR
      : TERMS_SECTIONS_AR
    : isPrivacy
      ? PRIVACY_SECTIONS_FR
      : TERMS_SECTIONS_FR;

  const title = isAr
    ? isPrivacy
      ? 'سياسة الخصوصية وحماية البيانات'
      : 'الشروط العامة للاستعمال'
    : isPrivacy
      ? 'Politique de confidentialité'
      : 'Conditions générales d’utilisation';

  const subtitle = isAr
    ? 'الخلية التقنية للرقمنة · ولاية الجزائر (16)'
    : "Env Réseaux · Direction de l'Environnement — Wilaya d'Alger (16)";

  return (
    <div className="min-h-dvh flex flex-col bg-canvas text-ink">
      <header className="border-b border-line bg-surface/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between gap-4 px-4 sm:px-6">
          <button
            type="button"
            onClick={onNavigateHome}
            className="flex items-center gap-2.5 text-start cursor-pointer whitespace-nowrap shrink-0"
          >
            <WilayaLogo size="sm" />
            <span className="font-display text-sm font-extrabold text-ink">
              Env Réseaux
            </span>
          </button>

          <nav
            aria-label="Documents légaux"
            className="hidden sm:flex items-center gap-5 text-xs font-semibold"
          >
            <button
              type="button"
              onClick={() => onSwitchDoc('privacy')}
              className={`cursor-pointer whitespace-nowrap transition-colors ${
                isPrivacy
                  ? 'text-primary underline underline-offset-4'
                  : 'text-muted hover:text-ink'
              }`}
            >
              {isAr ? 'الخصوصية' : 'Confidentialité'}
            </button>
            <button
              type="button"
              onClick={() => onSwitchDoc('terms')}
              className={`cursor-pointer whitespace-nowrap transition-colors ${
                !isPrivacy
                  ? 'text-primary underline underline-offset-4'
                  : 'text-muted hover:text-ink'
              }`}
            >
              {isAr ? 'الشروط العامة' : 'Conditions générales'}
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleLang}
              aria-label="Français / العربية"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-[var(--radius-control)] border border-line bg-surface px-2.5 py-1.5 text-xs font-semibold text-muted hover:bg-canvas-soft hover:text-primary cursor-pointer whitespace-nowrap"
            >
              <Globe className="h-3.5 w-3.5 text-emerald" strokeWidth={1.75} />
              <span>{isAr ? 'Français' : 'العربية'}</span>
            </button>
            <Button
              type="button"
              variant="primary"
              onClick={onNavigateHome}
              className="whitespace-nowrap"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>{isAr ? 'العودة إلى المنصة' : 'Accéder à la plateforme'}</span>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
        <article className="ui-card p-6 sm:p-10">
          <div className="flex items-center gap-2 text-xs font-semibold text-muted">
            {isPrivacy ? (
              <ShieldCheck className="h-4 w-4 text-emerald" />
            ) : (
              <FileText className="h-4 w-4 text-primary" />
            )}
            <span>{subtitle}</span>
            <span aria-hidden="true">·</span>
            <span>{isAr ? 'محدّث في 2026' : 'Mis à jour en 2026'}</span>
          </div>

          <h1 className="font-display mt-3 text-2xl font-extrabold tracking-tight text-ink sm:text-3xl [text-wrap:balance]">
            {title}
          </h1>

          <div className="mt-6 flex flex-wrap items-center gap-3 border-b border-line pb-5 text-xs sm:hidden">
            <button
              type="button"
              onClick={() => onSwitchDoc('privacy')}
              className={`font-semibold cursor-pointer ${
                isPrivacy ? 'text-primary underline' : 'text-muted'
              }`}
            >
              {isAr ? 'الخصوصية' : 'Confidentialité'}
            </button>
            <span className="text-muted" aria-hidden="true">
              /
            </span>
            <button
              type="button"
              onClick={() => onSwitchDoc('terms')}
              className={`font-semibold cursor-pointer ${
                !isPrivacy ? 'text-primary underline' : 'text-muted'
              }`}
            >
              {isAr ? 'الشروط العامة' : 'Conditions générales'}
            </button>
          </div>

          <div className="mt-8 divide-y divide-line">
            {sections.map((section) => (
              <section key={section.num} className="py-6 first:pt-0 last:pb-0">
                <div className="flex items-baseline gap-3">
                  <span className="font-mono-tabular text-xs font-bold text-primary">
                    {section.num}.
                  </span>
                  <h2 className="font-display text-base font-bold text-ink sm:text-lg">
                    {section.title}
                  </h2>
                </div>
                <p className="mt-2.5 max-w-[68ch] text-sm leading-relaxed text-muted sm:text-[15px]">
                  {section.body}
                </p>
              </section>
            ))}
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-6">
            <button
              type="button"
              onClick={onOpenCookieSettings}
              className="inline-flex min-h-10 items-center gap-2 rounded-[var(--radius-control)] border border-line bg-canvas-soft px-3.5 py-2 text-xs font-semibold text-ink hover:bg-canvas cursor-pointer"
            >
              <Cookie className="h-3.5 w-3.5 text-primary" />
              <span>
                {isAr ? 'إدارة تفضيلات ملفات الارتباط' : 'Gérer mes préférences cookies'}
              </span>
            </button>
            <Button type="button" variant="primary" onClick={onNavigateHome}>
              {isAr ? 'العودة إلى الرئيسية' : 'Retour à l’accueil'}
            </Button>
          </div>
        </article>
      </main>
    </div>
  );
};
