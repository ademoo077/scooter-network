import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  Cookie,
  Eye,
  FileText,
  Globe,
  HelpCircle,
  Image as ImageIcon,
  Info,
  LayoutTemplate,
  LogIn,
  Maximize2,
  Megaphone,
  Monitor,
  Moon,
  Palette,
  PanelTop,
  Phone,
  RotateCcw,
  Save,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
  Wrench,
  X,
} from 'lucide-react';
import type {
  AppSettings,
  LoginPageBannerLevel,
  LoginPageConfig,
  LoginPageHeroPreset,
} from '../types/anomaly';
import {
  countVisibleLoginSections,
  DEFAULT_LOGIN_PAGE_CONFIG,
  isSafeLoginImageUrl,
  normalizeLoginPageConfig,
} from '../utils/loginPageConfig';
import algiersTwilightImg from '../assets/images/algiers_bay_twilight_1797889114340.jpg';
import algiersDayImg from '../assets/images/algiers_satellite_day_1797895173309.jpg';
import algiersNightImg from '../assets/images/algiers_satellite_night_1797895174757.jpg';
import { LoginScreen } from './LoginScreen';

type EditorSectionId =
  | 'header'
  | 'hero'
  | 'auth'
  | 'banner'
  | 'footer'
  | 'appearance';

interface AdminLoginControlPanelProps {
  settings: AppSettings;
  savedSettings: AppSettings | null;
  busy: boolean;
  onChange: (next: AppSettings) => void;
  onSave: (e: React.FormEvent) => Promise<void>;
}

const HERO_PRESETS: {
  id: LoginPageHeroPreset;
  label: string;
  desc: string;
  thumb?: string;
}[] = [
  {
    id: 'algiers_twilight',
    label: "Baie d'Alger (crépuscule)",
    desc: 'Photo par défaut',
    thumb: algiersTwilightImg,
  },
  {
    id: 'algiers_day',
    label: 'Alger satellite (jour)',
    desc: 'Vue diurne claire',
    thumb: algiersDayImg,
  },
  {
    id: 'algiers_night',
    label: 'Alger satellite (nuit)',
    desc: 'Contraste nocturne',
    thumb: algiersNightImg,
  },
  {
    id: 'gradient_only',
    label: 'Dégradé institutionnel',
    desc: 'Sans photo de fond',
  },
  {
    id: 'custom',
    label: 'URL personnalisée',
    desc: 'Image HTTPS ou /assets/…',
  },
];

const BANNER_LEVELS: {
  id: LoginPageBannerLevel;
  label: string;
  activeCls: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    id: 'info',
    label: 'Info',
    activeCls: 'border-primary bg-primary/12 text-primary',
    icon: Info,
  },
  {
    id: 'success',
    label: 'Succès',
    activeCls: 'border-emerald bg-emerald/12 text-emerald',
    icon: CheckCircle2,
  },
  {
    id: 'warning',
    label: 'Alerte',
    activeCls: 'border-amber bg-amber/12 text-amber',
    icon: AlertTriangle,
  },
  {
    id: 'urgent',
    label: 'Urgent',
    activeCls: 'border-ruby bg-ruby/12 text-ruby',
    icon: AlertCircle,
  },
];

function ToggleTile({
  checked,
  onChange,
  title,
  description,
  icon: Icon,
}: {
  checked: boolean;
  onChange: (val: boolean) => void;
  title: string;
  description: string;
  icon?: React.ComponentType<{ className?: string }>;
}) {
  return (
    <label className="flex items-start justify-between gap-3 rounded-xl border border-line bg-canvas-soft/60 p-3 transition hover:bg-canvas-soft cursor-pointer">
      <div className="flex min-w-0 items-start gap-2.5">
        {Icon && (
          <Icon
            className={`mt-0.5 h-4 w-4 shrink-0 ${checked ? 'text-primary' : 'text-muted'}`}
          />
        )}
        <div className="min-w-0">
          <div className="text-xs font-bold text-ink">{title}</div>
          <div className="mt-0.5 text-[11px] leading-snug text-muted">
            {description}
          </div>
        </div>
      </div>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 shrink-0 accent-emerald"
      />
    </label>
  );
}

function BilingualInput({
  label,
  frValue,
  arValue,
  onFrChange,
  onArChange,
  frPlaceholder,
  arPlaceholder,
  multiline = false,
}: {
  label: string;
  frValue: string;
  arValue: string;
  onFrChange: (v: string) => void;
  onArChange: (v: string) => void;
  frPlaceholder?: string;
  arPlaceholder?: string;
  multiline?: boolean;
}) {
  const fieldCls =
    'w-full rounded-xl border border-line bg-surface px-3 py-2 text-xs text-ink placeholder:text-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20';
  return (
    <div className="space-y-1.5">
      <div className="text-xs font-bold text-ink">{label}</div>
      <div className="grid gap-2 sm:grid-cols-2">
        <div>
          <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-muted">
            Français
          </span>
          {multiline ? (
            <textarea
              rows={2}
              value={frValue}
              onChange={(e) => onFrChange(e.target.value)}
              placeholder={frPlaceholder}
              className={fieldCls}
            />
          ) : (
            <input
              type="text"
              value={frValue}
              onChange={(e) => onFrChange(e.target.value)}
              placeholder={frPlaceholder}
              className={fieldCls}
            />
          )}
        </div>
        <div>
          <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-muted">
            العربية
          </span>
          {multiline ? (
            <textarea
              rows={2}
              dir="rtl"
              value={arValue}
              onChange={(e) => onArChange(e.target.value)}
              placeholder={arPlaceholder}
              className={fieldCls}
            />
          ) : (
            <input
              type="text"
              dir="rtl"
              value={arValue}
              onChange={(e) => onArChange(e.target.value)}
              placeholder={arPlaceholder}
              className={fieldCls}
            />
          )}
        </div>
      </div>
    </div>
  );
}

export const AdminLoginControlPanel: React.FC<AdminLoginControlPanelProps> = ({
  settings,
  savedSettings,
  busy,
  onChange,
  onSave,
}) => {
  const [section, setSection] = useState<EditorSectionId>('hero');
  const [previewLang, setPreviewLang] = useState<'fr' | 'ar'>('fr');
  const [previewNeedsSetup, setPreviewNeedsSetup] = useState(false);
  const [previewDarkMode, setPreviewDarkMode] = useState(true);
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [fullscreenPreview, setFullscreenPreview] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const cfg = useMemo(
    () => normalizeLoginPageConfig(settings.loginPageConfig),
    [settings.loginPageConfig]
  );

  const savedCfg = useMemo(
    () => normalizeLoginPageConfig(savedSettings?.loginPageConfig),
    [savedSettings?.loginPageConfig]
  );

  const isDirty = useMemo(
    () => JSON.stringify(cfg) !== JSON.stringify(savedCfg),
    [cfg, savedCfg]
  );

  const sectionCounts = useMemo(() => countVisibleLoginSections(cfg), [cfg]);

  const customUrlInvalid =
    cfg.heroBackgroundPreset === 'custom' &&
    cfg.heroCustomImageUrl.trim().length > 0 &&
    !isSafeLoginImageUrl(cfg.heroCustomImageUrl);

  const updateCfg = (patch: Partial<LoginPageConfig>) => {
    onChange({
      ...settings,
      loginPageConfig: {
        ...cfg,
        ...patch,
      },
    });
  };

  const updateStat = (
    idx: number,
    patch: Partial<LoginPageConfig['stats'][number]>
  ) => {
    const nextStats = [0, 1, 2].map((i) =>
      i === idx ? { ...cfg.stats[i], ...patch } : { ...cfg.stats[i] }
    );
    updateCfg({ stats: nextStats });
  };

  const handleResetDefaults = () => {
    updateCfg({
      ...DEFAULT_LOGIN_PAGE_CONFIG,
      stats: DEFAULT_LOGIN_PAGE_CONFIG.stats.map((s) => ({ ...s })),
    });
    setConfirmReset(false);
  };

  const sectionTabs: {
    id: EditorSectionId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: string;
  }[] = [
    { id: 'header', label: 'En-tête', icon: PanelTop },
    { id: 'hero', label: 'Panneau Hero', icon: ImageIcon },
    { id: 'auth', label: 'Formulaire', icon: LogIn },
    {
      id: 'banner',
      label: 'Bannière & Maintenance',
      icon: Megaphone,
      badge: cfg.maintenanceMode
        ? 'MAINT.'
        : cfg.bannerEnabled
          ? 'ACTIF'
          : undefined,
    },
    { id: 'footer', label: 'Pied de page', icon: LayoutTemplate },
    { id: 'appearance', label: 'Apparence', icon: Palette },
  ];

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Top Hero Status & Save Bar */}
      <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5 shadow-xs">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-primary/10 px-2.5 py-1 text-[11px] font-bold text-primary">
                <ShieldCheck className="h-3.5 w-3.5" />
                Point de contrôle · Page Connexion
              </span>
              <span className="inline-flex items-center gap-1 rounded-lg border border-line bg-canvas-soft px-2.5 py-1 text-[11px] font-semibold text-ink">
                <Eye className="h-3.5 w-3.5 text-emerald" />
                {sectionCounts.visible} / {sectionCounts.total} sections visibles
              </span>
              {cfg.maintenanceMode && (
                <span className="inline-flex items-center gap-1 rounded-lg border border-amber/40 bg-amber/12 px-2.5 py-1 text-[11px] font-bold text-amber">
                  <Wrench className="h-3.5 w-3.5" />
                  Maintenance active
                </span>
              )}
              {cfg.bannerEnabled && (
                <span className="inline-flex items-center gap-1 rounded-lg border border-primary/30 bg-primary/10 px-2.5 py-1 text-[11px] font-bold text-primary">
                  <Megaphone className="h-3.5 w-3.5" />
                  Bannière affichée
                </span>
              )}
              {isDirty && (
                <span className="inline-flex items-center gap-1 rounded-lg border border-amber/40 bg-amber/15 px-2.5 py-1 text-[11px] font-bold text-amber">
                  Modifications non enregistrées
                </span>
              )}
            </div>
            <p className="text-xs leading-relaxed text-muted">
              Contrôlez chaque section de la page de connexion et du 1er démarrage
              en français et en arabe, avec aperçu en direct avant publication.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {confirmReset ? (
              <div className="flex items-center gap-1.5 rounded-xl border border-ruby/35 bg-ruby/10 px-2.5 py-1.5 text-xs">
                <span className="font-semibold text-ruby">Réinitialiser ?</span>
                <button
                  type="button"
                  onClick={handleResetDefaults}
                  className="rounded-lg bg-ruby px-2.5 py-1 font-bold text-white hover:opacity-90 cursor-pointer"
                >
                  Oui
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="rounded-lg border border-line bg-surface px-2 py-1 font-semibold text-ink hover:bg-canvas-soft cursor-pointer"
                >
                  Annuler
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-line bg-canvas-soft px-3 py-2 text-xs font-semibold text-ink transition hover:bg-surface cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Réinitialiser
              </button>
            )}

            <button
              type="submit"
              form="admin-login-control-form"
              disabled={busy || customUrlInvalid}
              className={`inline-flex min-h-10 items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white shadow-xs transition cursor-pointer disabled:opacity-50 ${
                isDirty
                  ? 'bg-emerald hover:opacity-95'
                  : 'bg-primary hover:bg-primary-bright'
              }`}
            >
              <Save className="h-3.5 w-3.5" />
              {busy ? 'Enregistrement…' : 'Enregistrer & publier'}
            </button>
          </div>
        </div>
      </section>

      {/* Main Split Workspace: Controls (Left) + Live Preview (Right) */}
      <div className="grid gap-4 xl:grid-cols-[1.05fr_.95fr] xl:items-start">
        {/* LEFT COLUMN: Section Tabs + Editor */}
        <form
          id="admin-login-control-form"
          onSubmit={onSave}
          className="min-w-0 space-y-4"
        >
          {/* Section switcher */}
          <div className="flex flex-wrap gap-1.5 rounded-2xl border border-line bg-surface p-2 shadow-xs">
            {sectionTabs.map((tab) => {
              const Icon = tab.icon;
              const active = section === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSection(tab.id)}
                  className={`inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-primary text-white shadow-xs'
                      : 'text-muted hover:bg-canvas-soft hover:text-ink'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{tab.label}</span>
                  {tab.badge && (
                    <span
                      className={`rounded-md px-1.5 py-0.5 text-[9.5px] font-bold ${
                        active
                          ? 'bg-white/20 text-white'
                          : tab.badge === 'MAINT.'
                            ? 'bg-amber/15 text-amber'
                            : 'bg-emerald/15 text-emerald'
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Active Section Card */}
          <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5 shadow-xs space-y-4">
            {section === 'header' && (
              <>
                <div className="border-b border-line pb-3">
                  <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
                    <PanelTop className="h-4 w-4 text-primary" />
                    Barre d’en-tête (Header)
                  </h3>
                  <p className="mt-0.5 text-xs text-muted">
                    Logo, libellé de marque, bouton d’installation PWA, langue et thème.
                  </p>
                </div>

                <div className="grid gap-2.5 sm:grid-cols-2">
                  <ToggleTile
                    checked={cfg.showHeader}
                    onChange={(v) => updateCfg({ showHeader: v })}
                    title="Afficher l’en-tête"
                    description="Barre supérieure contenant marque et contrôles."
                    icon={PanelTop}
                  />
                  <ToggleTile
                    checked={cfg.showHeaderLogo}
                    onChange={(v) => updateCfg({ showHeaderLogo: v })}
                    title="Logo Wilaya d’Alger"
                    description="Emblème affiché à gauche de la marque."
                    icon={ShieldCheck}
                  />
                  <ToggleTile
                    checked={cfg.showPwaButton}
                    onChange={(v) => updateCfg({ showPwaButton: v })}
                    title="Bouton installation PWA"
                    description="Permet d’installer l’application sur l’écran d’accueil."
                    icon={Smartphone}
                  />
                  <ToggleTile
                    checked={cfg.showLangToggle}
                    onChange={(v) => updateCfg({ showLangToggle: v })}
                    title="Sélecteur de langue (FR / العربية)"
                    description="Bouton de bascule bilingue en haut à droite."
                    icon={Globe}
                  />
                  <ToggleTile
                    checked={cfg.showThemeToggle}
                    onChange={(v) => updateCfg({ showThemeToggle: v })}
                    title="Bouton thème (Clair / Sombre)"
                    description="Ajoute une bascule rapide clair/sombre dans le header."
                    icon={previewDarkMode ? Moon : Sun}
                  />
                </div>

                <BilingualInput
                  label="Nom affiché dans l’en-tête (laisser vide pour le texte par défaut)"
                  frValue={cfg.brandFr}
                  arValue={cfg.brandAr}
                  onFrChange={(v) => updateCfg({ brandFr: v })}
                  onArChange={(v) => updateCfg({ brandAr: v })}
                  frPlaceholder="Environnement · Wilaya d'Alger"
                  arPlaceholder="البيئة · ولاية الجزائر"
                />
              </>
            )}

            {section === 'hero' && (
              <>
                <div className="border-b border-line pb-3">
                  <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
                    <ImageIcon className="h-4 w-4 text-primary" />
                    Panneau institutionnel (Hero)
                  </h3>
                  <p className="mt-0.5 text-xs text-muted">
                    Image de fond, emblème, titres, 3 compteurs clés et légende territoriale.
                  </p>
                </div>

                <div className="grid gap-2.5 sm:grid-cols-2">
                  <ToggleTile
                    checked={cfg.showHeroPanel}
                    onChange={(v) => updateCfg({ showHeroPanel: v })}
                    title="Afficher le panneau Hero"
                    description="Si désactivé, le formulaire se centre en une colonne."
                    icon={LayoutTemplate}
                  />
                  <ToggleTile
                    checked={cfg.showHeroEmblem}
                    onChange={(v) => updateCfg({ showHeroEmblem: v })}
                    title="Emblème institutionnel"
                    description="Grand logo en haut du panneau bleu nuit."
                    icon={ShieldCheck}
                  />
                  <ToggleTile
                    checked={cfg.showStatsCards}
                    onChange={(v) => updateCfg({ showStatsCards: v })}
                    title="Cartes de chiffres clés (14 / 57 / 14)"
                    description="Compteurs affichés en bas du panneau Hero."
                    icon={Sparkles}
                  />
                  <ToggleTile
                    checked={cfg.showHeroCaption}
                    onChange={(v) => updateCfg({ showHeroCaption: v })}
                    title="Légende territoriale"
                    description="Texte discret sous les chiffres clés."
                    icon={FileText}
                  />
                </div>

                {/* Position */}
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-ink">
                    <ArrowLeftRight className="h-3.5 w-3.5 text-primary" />
                    Position du panneau Hero (sur ordinateur)
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { id: 'start' as const, label: 'Avant le formulaire (défaut)' },
                      { id: 'end' as const, label: 'Après le formulaire (inversé)' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateCfg({ heroPosition: opt.id })}
                        className={`rounded-xl border px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                          cfg.heroPosition === opt.id
                            ? 'border-primary bg-primary/12 text-primary'
                            : 'border-line bg-canvas-soft/60 text-muted hover:text-ink'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Background preset */}
                <div className="space-y-2">
                  <div className="text-xs font-bold text-ink">Image de fond du panneau</div>
                  <div className="grid gap-2 sm:grid-cols-3">
                    {HERO_PRESETS.map((preset) => {
                      const active = cfg.heroBackgroundPreset === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => updateCfg({ heroBackgroundPreset: preset.id })}
                          className={`group overflow-hidden rounded-xl border text-start transition cursor-pointer ${
                            active
                              ? 'border-primary ring-2 ring-primary/25 bg-primary/6'
                              : 'border-line bg-canvas-soft/50 hover:border-primary/40'
                          }`}
                        >
                          <div className="relative h-14 w-full overflow-hidden bg-gradient-to-br from-[#061c46] via-[#0b3a8f] to-[#0f766e]">
                            {preset.thumb && (
                              <img
                                src={preset.thumb}
                                alt=""
                                className="h-full w-full object-cover opacity-80 transition group-hover:scale-105"
                              />
                            )}
                            {active && (
                              <span className="absolute end-1.5 top-1.5 inline-flex h-5 w-5 items-center justify-center rounded-full bg-primary text-white shadow-sm">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                              </span>
                            )}
                          </div>
                          <div className="p-2">
                            <div className="truncate text-[11px] font-bold text-ink">
                              {preset.label}
                            </div>
                            <div className="truncate text-[10px] text-muted">{preset.desc}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {cfg.heroBackgroundPreset === 'custom' && (
                    <div className="space-y-1">
                      <label className="block text-[11px] font-semibold text-ink">
                        URL de l’image personnalisée (https:// ou chemin local /assets/…)
                      </label>
                      <input
                        type="text"
                        value={cfg.heroCustomImageUrl}
                        onChange={(e) => updateCfg({ heroCustomImageUrl: e.target.value })}
                        placeholder="https://… ou /assets/…"
                        className={`w-full rounded-xl border bg-surface px-3 py-2 text-xs text-ink placeholder:text-muted focus:outline-none focus:ring-2 ${
                          customUrlInvalid
                            ? 'border-ruby focus:border-ruby focus:ring-ruby/20'
                            : 'border-line focus:border-primary focus:ring-primary/20'
                        }`}
                      />
                      {customUrlInvalid && (
                        <p className="text-[11px] font-semibold text-ruby">
                          URL non valide : utilisez uniquement https://, http:// ou un chemin commençant par /.
                        </p>
                      )}
                    </div>
                  )}

                  {cfg.heroBackgroundPreset !== 'gradient_only' && (
                    <div className="space-y-1 rounded-xl border border-line bg-canvas-soft/50 p-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-ink">Opacité de l’image</span>
                        <span className="font-mono-tabular font-bold text-primary">
                          {cfg.heroImageOpacity}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={cfg.heroImageOpacity}
                        onChange={(e) =>
                          updateCfg({ heroImageOpacity: Number(e.target.value) })
                        }
                        className="w-full accent-primary cursor-pointer"
                      />
                    </div>
                  )}
                </div>

                {/* Text overrides */}
                <div className="space-y-3 border-t border-line pt-4">
                  <BilingualInput
                    label="Mention officielle (ligne 1)"
                    frValue={cfg.republicFr}
                    arValue={cfg.republicAr}
                    onFrChange={(v) => updateCfg({ republicFr: v })}
                    onArChange={(v) => updateCfg({ republicAr: v })}
                    frPlaceholder="République Algérienne Démocratique et Populaire"
                    arPlaceholder="الجمهورية الجزائرية الديمقراطية الشعبية"
                  />
                  <BilingualInput
                    label="Direction / Entité (ligne 2)"
                    frValue={cfg.agencyFr}
                    arValue={cfg.agencyAr}
                    onFrChange={(v) => updateCfg({ agencyFr: v })}
                    onArChange={(v) => updateCfg({ agencyAr: v })}
                    frPlaceholder="Wilaya d'Alger · Direction de l'Environnement"
                    arPlaceholder="ولاية الجزائر · مديرية البيئة"
                  />
                  <BilingualInput
                    label="Titre principal du Hero"
                    frValue={cfg.heroTitleFr}
                    arValue={cfg.heroTitleAr}
                    onFrChange={(v) => updateCfg({ heroTitleFr: v })}
                    onArChange={(v) => updateCfg({ heroTitleAr: v })}
                    frPlaceholder="Pilotage environnemental de la Wilaya d'Alger."
                    arPlaceholder="القيادة البيئية لولاية الجزائر."
                  />
                  <BilingualInput
                    label="Description du Hero"
                    frValue={cfg.heroDescFr}
                    arValue={cfg.heroDescAr}
                    onFrChange={(v) => updateCfg({ heroDescFr: v })}
                    onArChange={(v) => updateCfg({ heroDescAr: v })}
                    frPlaceholder="Une seule vue pour la synthèse hebdomadaire…"
                    arPlaceholder="رؤية موحدة للحوصلة الأسبوعية…"
                    multiline
                  />
                  <BilingualInput
                    label="Légende sous les chiffres"
                    frValue={cfg.heroCaptionFr}
                    arValue={cfg.heroCaptionAr}
                    onFrChange={(v) => updateCfg({ heroCaptionFr: v })}
                    onArChange={(v) => updateCfg({ heroCaptionAr: v })}
                    frPlaceholder="Baie d'Alger · Couverture territoriale complète"
                    arPlaceholder="خليج الجزائر · تغطية شاملة لإقليم الولاية"
                  />
                </div>

                {/* 3 Stat Cards Editor */}
                <div className="space-y-2.5 border-t border-line pt-4">
                  <div className="text-xs font-bold text-ink">
                    Personnalisation des 3 compteurs clés
                  </div>
                  <p className="text-[11px] text-muted">
                    Laissez la valeur vide pour afficher automatiquement les chiffres réels du référentiel (14 / 57 / 14).
                  </p>
                  <div className="space-y-2">
                    {[
                      { idx: 0, defVal: '14', defFr: 'Circonscriptions', defAr: 'مقاطعات إدارية' },
                      { idx: 1, defVal: '57', defFr: 'Communes', defAr: 'بلدية' },
                      { idx: 2, defVal: '14', defFr: 'EPIC & directions', defAr: 'مؤسسات ومديريات' },
                    ].map(({ idx, defVal, defFr, defAr }) => {
                      const stat = cfg.stats[idx];
                      return (
                        <div
                          key={idx}
                          className="rounded-xl border border-line bg-canvas-soft/50 p-3 space-y-2"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-ink">
                              Compteur #{idx + 1}
                            </span>
                            <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-ink cursor-pointer">
                              <input
                                type="checkbox"
                                checked={stat.enabled}
                                onChange={(e) =>
                                  updateStat(idx, { enabled: e.target.checked })
                                }
                                className="h-4 w-4 accent-emerald"
                              />
                              Visible
                            </label>
                          </div>
                          <div className="grid gap-2 sm:grid-cols-[90px_1fr_1fr]">
                            <input
                              type="text"
                              value={stat.value}
                              onChange={(e) => updateStat(idx, { value: e.target.value })}
                              placeholder={defVal}
                              className="rounded-xl border border-line bg-surface px-3 py-1.5 text-xs font-mono-tabular text-ink placeholder:text-muted focus:border-primary focus:outline-none"
                            />
                            <input
                              type="text"
                              value={stat.labelFr}
                              onChange={(e) => updateStat(idx, { labelFr: e.target.value })}
                              placeholder={defFr}
                              className="rounded-xl border border-line bg-surface px-3 py-1.5 text-xs text-ink placeholder:text-muted focus:border-primary focus:outline-none"
                            />
                            <input
                              type="text"
                              dir="rtl"
                              value={stat.labelAr}
                              onChange={(e) => updateStat(idx, { labelAr: e.target.value })}
                              placeholder={defAr}
                              className="rounded-xl border border-line bg-surface px-3 py-1.5 text-xs text-ink placeholder:text-muted focus:border-primary focus:outline-none"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            {section === 'auth' && (
              <>
                <div className="border-b border-line pb-3">
                  <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
                    <LogIn className="h-4 w-4 text-primary" />
                    Carte d’authentification & 1er démarrage
                  </h3>
                  <p className="mt-0.5 text-xs text-muted">
                    Textes, options de sécurité, aide mot de passe et contact support.
                  </p>
                </div>

                <div className="grid gap-2.5 sm:grid-cols-2">
                  <ToggleTile
                    checked={cfg.showTopAccentBar}
                    onChange={(v) => updateCfg({ showTopAccentBar: v })}
                    title="Barre dégradée supérieure"
                    description="Ligne bleu → émeraude en haut de la carte."
                  />
                  <ToggleTile
                    checked={cfg.showSecurityBadge}
                    onChange={(v) => updateCfg({ showSecurityBadge: v })}
                    title="Badge « Accès sécurisé »"
                    description="Petit badge au-dessus du titre principal."
                    icon={ShieldCheck}
                  />
                  <ToggleTile
                    checked={cfg.showCapsLockWarning}
                    onChange={(v) => updateCfg({ showCapsLockWarning: v })}
                    title="Alerte Verr. Maj."
                    description="Avertit si la touche Majuscules est activée."
                    icon={AlertTriangle}
                  />
                  <ToggleTile
                    checked={cfg.showForgotPassword}
                    onChange={(v) => updateCfg({ showForgotPassword: v })}
                    title="Lien « Mot de passe oublié ? »"
                    description="Affiche une aide dépliable sous le bouton."
                    icon={HelpCircle}
                  />
                  <ToggleTile
                    checked={cfg.showSecurityNote}
                    onChange={(v) => updateCfg({ showSecurityNote: v })}
                    title="Note de sécurité en bas de carte"
                    description="Rappel cookie signé, blocage après 5 essais…"
                    icon={CheckCircle2}
                  />
                  <ToggleTile
                    checked={cfg.showSeedDemoCheckbox}
                    onChange={(v) => updateCfg({ showSeedDemoCheckbox: v })}
                    title="Option comptes de démo (1er démarrage)"
                    description="Case à cocher lors de l’initialisation initiale."
                    icon={Sparkles}
                  />
                  <ToggleTile
                    checked={cfg.showSupportContact}
                    onChange={(v) => updateCfg({ showSupportContact: v })}
                    title="Bloc contact support"
                    description="Affiche un téléphone et/ou email d’assistance."
                    icon={Phone}
                  />
                </div>

                {cfg.showSupportContact && (
                  <div className="grid gap-2.5 rounded-xl border border-line bg-canvas-soft/50 p-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-ink">
                        Téléphone d’assistance
                      </label>
                      <input
                        type="text"
                        value={cfg.supportPhone}
                        onChange={(e) => updateCfg({ supportPhone: e.target.value })}
                        placeholder="ex. 021 00 00 16"
                        className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-xs text-ink placeholder:text-muted focus:border-primary focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-ink">
                        Email support
                      </label>
                      <input
                        type="email"
                        value={cfg.supportEmail}
                        onChange={(e) => updateCfg({ supportEmail: e.target.value })}
                        placeholder="support@wilaya-alger.dz"
                        className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-xs text-ink placeholder:text-muted focus:border-primary focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                <div className="space-y-3 border-t border-line pt-4">
                  <BilingualInput
                    label="Badge de sécurité"
                    frValue={cfg.securityBadgeFr}
                    arValue={cfg.securityBadgeAr}
                    onFrChange={(v) => updateCfg({ securityBadgeFr: v })}
                    onArChange={(v) => updateCfg({ securityBadgeAr: v })}
                    frPlaceholder="Accès sécurisé · Wilaya 16"
                    arPlaceholder="ولوج مؤمّن · ولاية الجزائر"
                  />
                  <BilingualInput
                    label="Titre (mode Connexion)"
                    frValue={cfg.titleFr}
                    arValue={cfg.titleAr}
                    onFrChange={(v) => updateCfg({ titleFr: v })}
                    onArChange={(v) => updateCfg({ titleAr: v })}
                    frPlaceholder="Accès Sécurisé · Wilaya 16"
                    arPlaceholder="ولوج مؤمّن · ولاية الجزائر 16"
                  />
                  <BilingualInput
                    label="Sous-titre (mode Connexion)"
                    frValue={cfg.subtitleFr}
                    arValue={cfg.subtitleAr}
                    onFrChange={(v) => updateCfg({ subtitleFr: v })}
                    onArChange={(v) => updateCfg({ subtitleAr: v })}
                    frPlaceholder="Inspecteurs Scooters, Chefs de Section & Administration"
                    arPlaceholder="مفتشو الدراجات، رؤساء الأقسام والإدارة"
                  />
                  <BilingualInput
                    label="Texte du bouton (Connexion)"
                    frValue={cfg.submitLabelFr}
                    arValue={cfg.submitLabelAr}
                    onFrChange={(v) => updateCfg({ submitLabelFr: v })}
                    onArChange={(v) => updateCfg({ submitLabelAr: v })}
                    frPlaceholder="Accéder à mon espace de pilotage"
                    arPlaceholder="الدخول إلى منصة التسيير"
                  />
                  <BilingualInput
                    label="Titre (mode 1er démarrage)"
                    frValue={cfg.setupTitleFr}
                    arValue={cfg.setupTitleAr}
                    onFrChange={(v) => updateCfg({ setupTitleFr: v })}
                    onArChange={(v) => updateCfg({ setupTitleAr: v })}
                    frPlaceholder="Initialisation Administrateur (1er démarrage)"
                    arPlaceholder="إعداد حساب المدير الأول (التشغيل الأول)"
                  />
                  <BilingualInput
                    label="Sous-titre (mode 1er démarrage)"
                    frValue={cfg.setupSubtitleFr}
                    arValue={cfg.setupSubtitleAr}
                    onFrChange={(v) => updateCfg({ setupSubtitleFr: v })}
                    onArChange={(v) => updateCfg({ setupSubtitleAr: v })}
                    frPlaceholder="Aucun compte administrateur actif…"
                    arPlaceholder="لا يوجد حساب مدير نشط…"
                    multiline
                  />
                  <BilingualInput
                    label="Texte du bouton (1er démarrage)"
                    frValue={cfg.setupSubmitLabelFr}
                    arValue={cfg.setupSubmitLabelAr}
                    onFrChange={(v) => updateCfg({ setupSubmitLabelFr: v })}
                    onArChange={(v) => updateCfg({ setupSubmitLabelAr: v })}
                    frPlaceholder="Créer le compte administrateur"
                    arPlaceholder="إنشاء حساب المدير"
                  />
                  <BilingualInput
                    label="Aide « Mot de passe oublié ? »"
                    frValue={cfg.forgotHintFr}
                    arValue={cfg.forgotHintAr}
                    onFrChange={(v) => updateCfg({ forgotHintFr: v })}
                    onArChange={(v) => updateCfg({ forgotHintAr: v })}
                    multiline
                  />
                  <BilingualInput
                    label="Note de sécurité en bas de carte"
                    frValue={cfg.securityNoteFr}
                    arValue={cfg.securityNoteAr}
                    onFrChange={(v) => updateCfg({ securityNoteFr: v })}
                    onArChange={(v) => updateCfg({ securityNoteAr: v })}
                    multiline
                  />
                </div>
              </>
            )}

            {section === 'banner' && (
              <>
                <div className="border-b border-line pb-3">
                  <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
                    <Megaphone className="h-4 w-4 text-primary" />
                    Bannière d’annonce & Mode Maintenance
                  </h3>
                  <p className="mt-0.5 text-xs text-muted">
                    Diffusez une consigne visible avant la connexion ou activez la maintenance.
                  </p>
                </div>

                {/* Announcement banner */}
                <div className="space-y-3 rounded-xl border border-line bg-canvas-soft/40 p-3.5">
                  <ToggleTile
                    checked={cfg.bannerEnabled}
                    onChange={(v) => updateCfg({ bannerEnabled: v })}
                    title="Activer la bannière d’information"
                    description="Apparaît au-dessus de la page de connexion pour tous les visiteurs."
                    icon={Megaphone}
                  />

                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {BANNER_LEVELS.map((lvl) => {
                      const Icon = lvl.icon;
                      const active = cfg.bannerLevel === lvl.id;
                      return (
                        <button
                          key={lvl.id}
                          type="button"
                          onClick={() => updateCfg({ bannerLevel: lvl.id })}
                          className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-bold transition cursor-pointer ${
                            active
                              ? lvl.activeCls
                              : 'border-line bg-surface text-muted hover:text-ink'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                          {lvl.label}
                        </button>
                      );
                    })}
                  </div>

                  <BilingualInput
                    label="Titre de la bannière"
                    frValue={cfg.bannerTitleFr}
                    arValue={cfg.bannerTitleAr}
                    onFrChange={(v) => updateCfg({ bannerTitleFr: v })}
                    onArChange={(v) => updateCfg({ bannerTitleAr: v })}
                    frPlaceholder="Information importante"
                    arPlaceholder="إعلان هام"
                  />
                  <BilingualInput
                    label="Message de la bannière"
                    frValue={cfg.bannerMessageFr}
                    arValue={cfg.bannerMessageAr}
                    onFrChange={(v) => updateCfg({ bannerMessageFr: v })}
                    onArChange={(v) => updateCfg({ bannerMessageAr: v })}
                    frPlaceholder="Une mise à jour sera effectuée ce soir à 22h00…"
                    arPlaceholder="سيتم إجراء تحديث للنظام مساء اليوم…"
                    multiline
                  />
                </div>

                {/* Maintenance mode */}
                <div className="space-y-3 rounded-xl border border-amber/35 bg-amber/8 p-3.5">
                  <ToggleTile
                    checked={cfg.maintenanceMode}
                    onChange={(v) => updateCfg({ maintenanceMode: v })}
                    title="Activer le bandeau de maintenance"
                    description="Affiche une alerte de maintenance bien visible sur la page de connexion."
                    icon={Wrench}
                  />
                  <ToggleTile
                    checked={cfg.maintenanceBlockNonAdmin}
                    onChange={(v) => updateCfg({ maintenanceBlockNonAdmin: v })}
                    title="Suspendre la connexion des comptes non-administrateurs"
                    description="Le serveur bloque les connexions non-admin (HTTP 503). Les administrateurs peuvent toujours se connecter."
                    icon={ShieldCheck}
                  />
                  <BilingualInput
                    label="Message de maintenance"
                    frValue={cfg.maintenanceMessageFr}
                    arValue={cfg.maintenanceMessageAr}
                    onFrChange={(v) => updateCfg({ maintenanceMessageFr: v })}
                    onArChange={(v) => updateCfg({ maintenanceMessageAr: v })}
                    frPlaceholder="La plateforme est en maintenance. Seuls les administrateurs peuvent se connecter."
                    arPlaceholder="المنصة في وضع الصيانة مؤقتًا. الدخول متاح للمسؤولين فقط."
                    multiline
                  />
                </div>
              </>
            )}

            {section === 'footer' && (
              <>
                <div className="border-b border-line pb-3">
                  <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
                    <LayoutTemplate className="h-4 w-4 text-primary" />
                    Pied de page (Footer)
                  </h3>
                  <p className="mt-0.5 text-xs text-muted">
                    Texte d’attribution et liens légaux en bas de la page.
                  </p>
                </div>

                <div className="grid gap-2.5 sm:grid-cols-2">
                  <ToggleTile
                    checked={cfg.showFooter}
                    onChange={(v) => updateCfg({ showFooter: v })}
                    title="Afficher le pied de page"
                    description="Masque ou affiche toute la barre inférieure."
                    icon={LayoutTemplate}
                  />
                  <ToggleTile
                    checked={cfg.showPrivacyLink}
                    onChange={(v) => updateCfg({ showPrivacyLink: v })}
                    title="Politique de confidentialité"
                    description="Lien vers /confidentialite."
                    icon={ShieldCheck}
                  />
                  <ToggleTile
                    checked={cfg.showTermsLink}
                    onChange={(v) => updateCfg({ showTermsLink: v })}
                    title="Conditions générales"
                    description="Lien vers /conditions."
                    icon={FileText}
                  />
                  <ToggleTile
                    checked={cfg.showCookieLink}
                    onChange={(v) => updateCfg({ showCookieLink: v })}
                    title="Gérer les cookies"
                    description="Ouvre le panneau de préférences cookies."
                    icon={Cookie}
                  />
                </div>

                <BilingualInput
                  label="Texte gauche du pied de page"
                  frValue={cfg.footerTextFr}
                  arValue={cfg.footerTextAr}
                  onFrChange={(v) => updateCfg({ footerTextFr: v })}
                  onArChange={(v) => updateCfg({ footerTextAr: v })}
                  frPlaceholder="Cellule Technique de Numérisation · Contrôle & Synthèse"
                  arPlaceholder="الخلية التقنية للرقمنة · المراقبة والحوصلة"
                />
              </>
            )}

            {section === 'appearance' && (
              <>
                <div className="border-b border-line pb-3">
                  <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
                    <Palette className="h-4 w-4 text-primary" />
                    Ambiance & Apparence
                  </h3>
                  <p className="mt-0.5 text-xs text-muted">
                    Effets atmosphériques, densité visuelle et thème initial par défaut.
                  </p>
                </div>

                <ToggleTile
                  checked={cfg.showGlows}
                  onChange={(v) => updateCfg({ showGlows: v })}
                  title="Lueurs atmosphériques en arrière-plan"
                  description="Halos bleu nuit et émeraude subtils autour des cartes."
                  icon={Sparkles}
                />

                <div className="space-y-1.5">
                  <div className="text-xs font-bold text-ink">Densité de la mise en page</div>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { id: 'comfortable' as const, label: 'Confortable (défaut)' },
                      { id: 'compact' as const, label: 'Compacte' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateCfg({ layoutDensity: opt.id })}
                        className={`rounded-xl border px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                          cfg.layoutDensity === opt.id
                            ? 'border-primary bg-primary/12 text-primary'
                            : 'border-line bg-canvas-soft/60 text-muted hover:text-ink'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-xs font-bold text-ink">
                    Thème initial pour les nouveaux visiteurs
                  </div>
                  <p className="text-[11px] text-muted">
                    Appliqué uniquement lorsqu’un visiteur n’a pas encore choisi manuellement son thème.
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: 'system' as const, label: 'Système' },
                      { id: 'dark' as const, label: 'Sombre' },
                      { id: 'light' as const, label: 'Clair' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateCfg({ defaultColorScheme: opt.id })}
                        className={`rounded-xl border px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                          cfg.defaultColorScheme === opt.id
                            ? 'border-primary bg-primary/12 text-primary'
                            : 'border-line bg-canvas-soft/60 text-muted hover:text-ink'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
          </section>
        </form>

        {/* RIGHT COLUMN: Sticky Live Preview */}
        <section className="min-w-0 xl:sticky xl:top-4 space-y-3 rounded-2xl border border-line bg-surface p-3.5 sm:p-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2.5">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-2 w-2 rounded-full bg-emerald" />
              <span className="text-xs font-bold text-ink">Aperçu en direct</span>
            </div>

            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => setPreviewNeedsSetup((p) => !p)}
                className={`rounded-lg border px-2 py-1 text-[10.5px] font-semibold cursor-pointer ${
                  previewNeedsSetup
                    ? 'border-emerald bg-emerald/12 text-emerald'
                    : 'border-line bg-canvas-soft text-muted hover:text-ink'
                }`}
              >
                {previewNeedsSetup ? '1er démarrage' : 'Connexion'}
              </button>
              <button
                type="button"
                onClick={() => setPreviewLang((l) => (l === 'fr' ? 'ar' : 'fr'))}
                className="rounded-lg border border-line bg-canvas-soft px-2 py-1 text-[10.5px] font-semibold text-ink hover:bg-surface cursor-pointer"
              >
                {previewLang === 'fr' ? 'FR' : 'AR'}
              </button>
              <button
                type="button"
                onClick={() => setPreviewDarkMode((d) => !d)}
                aria-label="Basculer aperçu clair/sombre"
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-line bg-canvas-soft text-ink hover:bg-surface cursor-pointer"
              >
                {previewDarkMode ? (
                  <Sun className="h-3.5 w-3.5 text-amber" />
                ) : (
                  <Moon className="h-3.5 w-3.5 text-primary" />
                )}
              </button>
              <button
                type="button"
                onClick={() =>
                  setPreviewDevice((d) => (d === 'desktop' ? 'mobile' : 'desktop'))
                }
                aria-label="Basculer format bureau/mobile"
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-line bg-canvas-soft text-ink hover:bg-surface cursor-pointer"
              >
                {previewDevice === 'desktop' ? (
                  <Smartphone className="h-3.5 w-3.5" />
                ) : (
                  <Monitor className="h-3.5 w-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setFullscreenPreview(true)}
                aria-label="Agrandir l’aperçu"
                title="Agrandir l’aperçu"
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-line bg-canvas-soft text-ink hover:bg-surface cursor-pointer"
              >
                <Maximize2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-line bg-canvas-soft/50 p-2">
            <div
              className={`mx-auto transition-all duration-200 overflow-hidden rounded-xl shadow-sm ${
                previewDevice === 'mobile' ? 'max-w-[360px]' : 'w-full'
              }`}
            >
              <div className={previewDevice === 'desktop' ? 'origin-top scale-[0.72] w-[138.8%] -mb-[28%]' : ''}>
                <LoginScreen
                  isPreview
                  previewConfig={cfg}
                  previewLang={previewLang}
                  previewNeedsSetup={previewNeedsSetup}
                  previewDarkMode={previewDarkMode}
                />
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Fullscreen Preview Modal */}
      {fullscreenPreview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/70 p-3 sm:p-6 backdrop-blur-sm"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setFullscreenPreview(false);
          }}
        >
          <div className="flex max-h-[92dvh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl">
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line px-4 py-2.5">
              <div className="flex items-center gap-2 text-xs font-bold text-ink">
                <Eye className="h-4 w-4 text-primary" />
                Aperçu plein écran — Page Connexion
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPreviewNeedsSetup((p) => !p)}
                  className="rounded-lg border border-line bg-canvas-soft px-2.5 py-1 text-[11px] font-semibold text-ink cursor-pointer"
                >
                  {previewNeedsSetup ? '1er démarrage' : 'Connexion'}
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewLang((l) => (l === 'fr' ? 'ar' : 'fr'))}
                  className="rounded-lg border border-line bg-canvas-soft px-2.5 py-1 text-[11px] font-semibold text-ink cursor-pointer"
                >
                  {previewLang === 'fr' ? 'FR → AR' : 'AR → FR'}
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewDarkMode((d) => !d)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-canvas-soft text-ink cursor-pointer"
                >
                  {previewDarkMode ? (
                    <Sun className="h-4 w-4 text-amber" />
                  ) : (
                    <Moon className="h-4 w-4 text-primary" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setFullscreenPreview(false)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-canvas-soft text-ink hover:bg-ruby/10 hover:text-ruby cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto">
              <LoginScreen
                isPreview
                previewConfig={cfg}
                previewLang={previewLang}
                previewNeedsSetup={previewNeedsSetup}
                previewDarkMode={previewDarkMode}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
