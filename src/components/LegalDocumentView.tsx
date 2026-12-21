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

interface LegalSection {
  number: string;
  title: string;
  paragraphs: string[];
  bullets?: string[];
}

const PRIVACY_SECTIONS_AR: LegalSection[] = [
  {
    number: '1',
    title: 'الجهة المسؤولة عن معالجة البيانات',
    paragraphs: [
      'تُدار منصة «Env Réseaux» من طرف الخلية التقنية للرقمنة التابعة لمديرية البيئة — ولاية الجزائر (16)، وذلك في إطار المهمة العمومية المتمثلة في رصد الاختلالات البيئية، ومتابعة معالجتها، وتنسيق تدخلات الفرق الميدانية عبر إقليم الولاية.',
    ],
  },
  {
    number: '2',
    title: 'البيانات المجمّعة وأغراض المعالجة',
    paragraphs: [
      'تقتصر البيانات المعالجة حصرياً على ما يقتضيه السير الحسن للمرفق العمومي، وتشمل الفئات التالية:',
    ],
    bullets: [
      'بيانات الحسابات المهنية المؤهّلة: اسم المستخدم، الاسم الكامل، الدور الوظيفي، والقطاع أو البلديات المسندة.',
      'بيانات البلاغات البيئية: نوع الاختلال، الملاحظات التقنية، والإحداثيات الجغرافية للموقع المعني.',
      'الصور التوثيقية الميدانية (قبل وبعد التدخل) لإثبات إنجاز الأشغال والتحقق من جودتها.',
      'سجلات التدقيق والتتبع الزمني للعمليات الإدارية والمصادقات.',
    ],
  },
  {
    number: '3',
    title: 'ملفات تعريف الارتباط وقياس الاستخدام الداخلي',
    paragraphs: [
      'تعتمد المنصة على ملف تعريف ارتباط (كوكي) تقني مشفّر وضروري للحفاظ على جلسة الدخول الآمنة وضمان الحماية من الطلبات غير المصرّح بها. لا يمكن تعطيل هذا الملف لأنه شرط أساسي لعمل المنصة.',
      'وبموافقتك المسبقة ومع احترام إشارة المتصفح بعدم التتبع (Do-Not-Track)، تُسجّل إحصائيات استخدام داخلية مجهولة الهوية كلياً عبر بصمة يومية مشفّرة غير قابلة للعكس (SHA-256)، بهدف تحسين سرعة الاستجابة وتجربة الاستخدام، ودون اللجوء إلى أي متتبعات إعلانية أو جهات خارجية.',
    ],
  },
  {
    number: '4',
    title: 'أمن المعلومات، مدة الحفظ وحقوق المستخدمين',
    paragraphs: [
      'تُحمى جميع الاتصالات بتشفير HTTPS، كما تُخزّن كلمات المرور بصيغة مجزّأة (Hash) غير قابلة للقراءة. يخضع الولوج إلى الملفات لعزل صارم وفق المقاطعة الإدارية والبلدية المسندة لكل مستخدم.',
      'يُحتفظ بالبيانات طوال المدة اللازمة لأداء المهمة العمومية والأرشفة الإدارية. ويمكنك في أي وقت تعديل تفضيلات ملفات تعريف الارتباط من خلال الزر أدناه، أو التواصل مع إدارة ولاية الجزائر (16) للاستفسار حول بيانات حسابك المهني.',
    ],
  },
];

const PRIVACY_SECTIONS_FR: LegalSection[] = [
  {
    number: '1',
    title: 'Responsable du traitement',
    paragraphs: [
      "La plateforme Env Réseaux est administrée par la Cellule Technique de Numérisation de la Direction de l'Environnement — Wilaya d'Alger (16) pour le suivi opérationnel des anomalies environnementales et la coordination des équipes terrain.",
    ],
  },
  {
    number: '2',
    title: 'Données collectées et finalités',
    paragraphs: [
      'Les données traitées se limitent strictement aux besoins du service public :',
    ],
    bullets: [
      'Comptes professionnels habilités (identifiant, nom complet, rôle, périmètre territorial).',
      'Signalements environnementaux géolocalisés et observations techniques.',
      "Photographies avant/après intervention permettant d'attester le traitement.",
      'Journaux de traçabilité et d’audit des actions administratives.',
    ],
  },
  {
    number: '3',
    title: "Cookies & mesure d'audience interne",
    paragraphs: [
      "La plateforme utilise un cookie de session chiffré indispensable à l'authentification et à la protection CSRF.",
      "Sous réserve de votre consentement et du respect du signal Do-Not-Track, des statistiques internes anonymisées (empreinte journalière SHA-256 non réversible) sont enregistrées sans aucun traceur publicitaire ou tiers.",
    ],
  },
  {
    number: '4',
    title: 'Sécurité, conservation et droits',
    paragraphs: [
      "Les échanges sont chiffrés via HTTPS, les mots de passe sont hachés et l'accès est strictement cloisonné par circonscription administrative et commune.",
      "Vous pouvez modifier vos préférences de cookies à tout moment ou contacter l'administration Wilaya 16 concernant votre compte professionnel.",
    ],
  },
];

const TERMS_SECTIONS_AR: LegalSection[] = [
  {
    number: '1',
    title: 'موضوع المنصة وإطارها المؤسساتي',
    paragraphs: [
      'تُعدّ منصة «Env Réseaux» أداة مؤسساتية رسمية مخصّصة لرصد الاختلالات البيئية وتصنيفها، ومتابعة معالجتها ميدانياً، وإعداد الحوصلة الأسبوعية عبر 57 بلدية و14 مقاطعة إدارية تابعة لولاية الجزائر (16).',
    ],
  },
  {
    number: '2',
    title: 'شروط الولوج وسرية بيانات الدخول',
    paragraphs: [
      'يقتصر الولوج إلى الفضاءات التشغيلية على الأعوان والمستخدمين المؤهّلين حصرياً (مفتشو الدراجات النارية، رؤساء الأقسام، والإدارة المركزية).',
      'يتحمّل كل مستخدم المسؤولية الكاملة عن سرية اسم المستخدم وكلمة المرور الخاصة به، وعن دقة وصحة المعاينات والبيانات التي يقوم بإدخالها، كما يُلزم بتغيير كلمة المرور المؤقتة عند أول تسجيل دخول.',
    ],
  },
  {
    number: '3',
    title: 'الأدلة الفوتوغرافية وتحديد الموقع الجغرافي',
    paragraphs: [
      'يجب أن تقتصر الصور المرفوعة (قبل وبعد التدخل) وإحداثيات GPS المسجّلة على الطريق العمومي والنقاط السوداء البيئية الواقعة ضمن نطاق الصلاحيات المسندة للمستخدم.',
      'يُحظر رفع أي صور أو معطيات تمسّ بالحياة الخاصة للمواطنين أو لا تمتّ بصلة مباشرة إلى مهام المراقبة البيئية.',
    ],
  },
  {
    number: '4',
    title: 'توفّر الخدمة وسجل التدقيق الإداري',
    paragraphs: [
      'تخضع جميع العمليات الحساسة (إنشاء البلاغات، تعديلها، إغلاقها، المصادقات، وإدارة الحسابات) لتسجيل آمن ضمن سجل تدقيق زمني يضمن الشفافية الكاملة وإمكانية تتبّع التدخلات الإدارية.',
      'تحتفظ الإدارة بحق تعليق أي حساب في حال الاستخدام غير المطابق أو الإخلال بالتزامات السرية والمسؤولية المهنية.',
    ],
  },
];

const TERMS_SECTIONS_FR: LegalSection[] = [
  {
    number: '1',
    title: 'Objet du service',
    paragraphs: [
      "Env Réseaux est un outil institutionnel dédié au signalement, à la qualification, au suivi de traitement et à la synthèse hebdomadaire des anomalies environnementales sur les 57 communes et 14 circonscriptions administratives de la Wilaya d'Alger.",
    ],
  },
  {
    number: '2',
    title: 'Accès et confidentialité des identifiants',
    paragraphs: [
      "L'accès aux espaces opérationnels est strictement réservé aux agents habilités (inspecteurs scooter, chefs de section et administrateurs).",
      'Chaque utilisateur est responsable de la confidentialité de ses identifiants, du renouvellement du mot de passe temporaire et de la véracité des constats saisis.',
    ],
  },
  {
    number: '3',
    title: 'Preuves photographiques et géolocalisation',
    paragraphs: [
      'Les photographies téléversées (avant/après) et les coordonnées GPS doivent concerner exclusivement la voie publique et les points noirs environnementaux dans le périmètre assigné.',
      "Il est interdit de téléverser des contenus portant atteinte à la vie privée des tiers ou sans rapport avec la mission de contrôle environnemental.",
    ],
  },
  {
    number: '4',
    title: 'Disponibilité & journalisation',
    paragraphs: [
      "Les actions critiques font l'objet d'une journalisation d'audit sécurisée afin de garantir la traçabilité administrative des interventions et validations.",
    ],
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
  const sections = isPrivacy
    ? isAr
      ? PRIVACY_SECTIONS_AR
      : PRIVACY_SECTIONS_FR
    : isAr
      ? TERMS_SECTIONS_AR
      : TERMS_SECTIONS_FR;

  return (
    <div className="min-h-dvh bg-canvas text-ink">
      <header className="border-b border-line bg-surface/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between gap-3 px-4 sm:px-6">
          <button
            type="button"
            onClick={onNavigateHome}
            className="inline-flex items-center gap-2 text-xs font-bold text-primary hover:underline cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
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
              aria-label={isAr ? 'التبديل إلى اللغة الفرنسية' : 'التبديل إلى اللغة العربية'}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-[var(--radius-control)] border border-line bg-surface px-2.5 text-xs font-semibold text-muted hover:text-primary cursor-pointer"
            >
              <Globe className="h-3.5 w-3.5 text-emerald" />
              <span>{lang === 'fr' ? 'العربية' : 'Français'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <article className="ui-card space-y-6 p-6 sm:p-8">
          <div className="flex items-start gap-3.5 border-b border-line pb-5 sm:items-center">
            <WilayaLogo size="md" />
            <div className="min-w-0">
              <div className="text-xs font-bold text-primary sm:text-[11px] ltr:uppercase ltr:tracking-wider">
                {isAr
                  ? 'مديرية البيئة · ولاية الجزائر (16)'
                  : "Direction de l'Environnement · Wilaya d'Alger (16)"}
              </div>
              <h1 className="font-display mt-1 text-xl font-extrabold text-ink sm:text-2xl">
                {isPrivacy
                  ? isAr
                    ? 'سياسة الخصوصية وحماية البيانات الشخصية'
                    : 'Politique de confidentialité & protection des données'
                  : isAr
                    ? 'الشروط العامة لاستخدام المنصة'
                    : "Conditions générales d'utilisation"}
              </h1>
              <p className="mt-1 text-xs text-muted">
                {isAr
                  ? 'الخلية التقنية للرقمنة · وثيقة تنظيمية رسمية موجّهة لمستخدمي منصة Env Réseaux'
                  : 'Cellule Technique de Numérisation · Document officiel destiné aux utilisateurs de Env Réseaux'}
              </p>
            </div>
          </div>

          <div
            className={`space-y-6 text-ink ${
              isAr ? 'text-[15px] leading-8' : 'text-sm leading-relaxed'
            }`}
          >
            {sections.map((section) => (
              <section
                key={section.number}
                className="space-y-2.5 border-s-2 border-primary/25 ps-4"
              >
                <h2 className="font-display flex items-center gap-2 text-base font-bold text-primary sm:text-[17px]">
                  <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-primary/10 font-mono-tabular text-xs font-bold text-primary">
                    {section.number}
                  </span>
                  <span>{section.title}</span>
                </h2>
                {section.paragraphs.map((paragraph, idx) => (
                  <p key={idx} className="text-muted">
                    {paragraph}
                  </p>
                ))}
                {section.bullets && (
                  <ul className="list-disc space-y-1.5 ps-5 text-muted">
                    {section.bullets.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5 text-xs">
            <button
              type="button"
              onClick={onOpenCookieSettings}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-[var(--radius-control)] border border-line bg-canvas-soft px-3.5 font-semibold text-ink hover:bg-surface cursor-pointer"
            >
              <Cookie className="h-3.5 w-3.5 text-amber" />
              <span>
                {isAr
                  ? 'إدارة تفضيلات ملفات تعريف الارتباط'
                  : 'Gérer mes choix cookies'}
              </span>
            </button>
            <button
              type="button"
              onClick={onNavigateHome}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-[var(--radius-control)] bg-primary px-4 font-bold text-white hover:brightness-110 cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" />
              <span>{isAr ? 'العودة إلى الرئيسية' : "Accéder à l'accueil"}</span>
            </button>
          </div>
        </article>
      </main>
    </div>
  );
};
