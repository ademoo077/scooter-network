import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Fingerprint,
  HelpCircle,
  Link2,
  ListChecks,
  Map as MapIcon,
  MapPin,
  Megaphone,
  Mic,
  Phone,
  Plus,
  RefreshCw,
  Save,
  Share2,
  ShieldAlert,
  Smartphone,
  StickyNote,
  Sun,
  Trash2,
  User,
  Wrench,
  Zap,
} from 'lucide-react';
import {
  AppSettings,
  MobileChecklistItem,
  MobileChecklistSubmission,
  MobileCustomAction,
  ScooterTelemetryUnit,
} from '../types/anomaly';
import { api } from '../utils/api';
import { normalizeQualifyAllowedRoles } from '../utils/qualifyPolicy';

interface AdminMobileControlPanelProps {
  settings: AppSettings;
  savedSettings: AppSettings | null;
  busy: boolean;
  connectedCount?: number;
  telemetryUnits?: ScooterTelemetryUnit[];
  onChange: (next: AppSettings) => void;
  onSave: (e: React.FormEvent) => Promise<void>;
}

function getAlgiersToday(): string {
  return new Date(Date.now() + 3600_000).toISOString().slice(0, 10);
}

function compareSemver(a: string, b: string): number {
  const pa = a.split('-')[0].split('.').map((x) => Number(x) || 0);
  const pb = b.split('-')[0].split('.').map((x) => Number(x) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) - (pb[i] ?? 0);
  }
  return 0;
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function isSafeHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw.trim());
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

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

export const AdminMobileControlPanel: React.FC<AdminMobileControlPanelProps> = ({
  settings,
  savedSettings,
  busy,
  connectedCount,
  telemetryUnits = [],
  onChange,
  onSave,
}) => {
  const [actionLabel, setActionLabel] = useState('');
  const [actionLabelAr, setActionLabelAr] = useState('');
  const [actionKind, setActionKind] = useState<'tel' | 'url' | 'note'>('tel');
  const [actionValue, setActionValue] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  const [checkLabel, setCheckLabel] = useState('');
  const [checkLabelAr, setCheckLabelAr] = useState('');
  const [checkRequired, setCheckRequired] = useState(false);

  const [checklistDate, setChecklistDate] = useState<string>(() => getAlgiersToday());
  const [submissions, setSubmissions] = useState<MobileChecklistSubmission[]>([]);
  const [loadingSubmissions, setLoadingSubmissions] = useState(false);
  const [showMobilePreview, setShowMobilePreview] = useState(false);

  const loadSubmissions = useCallback(async (targetDate: string) => {
    setLoadingSubmissions(true);
    try {
      const res = await api.getAdminMobileChecklists(targetDate);
      setSubmissions(res.submissions ?? []);
    } catch {
      setSubmissions([]);
    } finally {
      setLoadingSubmissions(false);
    }
  }, []);

  useEffect(() => {
    void loadSubmissions(checklistDate);
  }, [checklistDate, loadSubmissions]);

  const submissionByUser = useMemo(() => {
    const map = new Map<number, MobileChecklistSubmission>();
    for (const s of submissions) map.set(s.userId, s);
    return map;
  }, [submissions]);

  const minVersion = (settings.mobileMinAppVersion ?? '1.0.0').trim();

  const customActions = settings.mobileCustomActions ?? [];
  const checklistItems = settings.mobileChecklistItems ?? [];

  const isDirty = useMemo(() => {
    if (!savedSettings) return false;
    return JSON.stringify(settings) !== JSON.stringify(savedSettings);
  }, [settings, savedSettings]);

  const activeFlags = {
    map: settings.mobileShowMapTab !== false,
    perimeter: settings.mobileShowPerimeterTab !== false,
    pages: settings.mobileShowPagesTab !== false,
    history: settings.mobileShowHistoryTab !== false,
    guide: settings.mobileShowGuideButton !== false,
    broadcasts: settings.mobileShowBroadcastsBanner !== false,
    biometrics: settings.mobileEnableBiometrics !== false,
    voice: settings.mobileEnableVoiceNotes !== false,
    presets: settings.mobileEnableQuickPresets !== false,
    xl: settings.mobileEnableXlModeToggle !== false,
    maintenance: Boolean(settings.mobileMaintenanceMode),
  };

  const applyPreset = (
    mode: 'standard' | 'express' | 'strict' | 'maintenance'
  ) => {
    if (mode === 'standard') {
      onChange({
        ...settings,
        mobileMaintenanceMode: false,
        mobileShowMapTab: true,
        mobileShowPerimeterTab: true,
        mobileShowPagesTab: true,
        mobileShowHistoryTab: true,
        mobileShowGuideButton: true,
        mobileShowBroadcastsBanner: true,
        mobileEnableBiometrics: true,
        mobileEnableVoiceNotes: true,
        mobileEnableQuickPresets: true,
        mobileEnableXlModeToggle: true,
        scooterCanCreateAnomaly: true,
        scooterCanQualifyInterception: false,
        qualifyAllowedRoles: {
          ...normalizeQualifyAllowedRoles(settings),
          scooter: false,
        },
        scooterRequireVideoLink: true,
        scooterRequireGpsOnCreate: true,
        scooterCanEditLocation: true,
        scooterCanAddSocialPage: true,
        allowOfflineQueue: true,
        defaultScooterSort: 'priority',
      });
    } else if (mode === 'express') {
      onChange({
        ...settings,
        mobileMaintenanceMode: false,
        mobileShowMapTab: true,
        mobileShowPerimeterTab: false,
        mobileShowPagesTab: true,
        mobileShowHistoryTab: true,
        mobileShowGuideButton: false,
        mobileEnableQuickPresets: true,
        mobileEnableVoiceNotes: true,
        mobileEnableXlModeToggle: true,
        scooterCanCreateAnomaly: true,
        scooterCanQualifyInterception: false,
        qualifyAllowedRoles: {
          ...normalizeQualifyAllowedRoles(settings),
          scooter: false,
        },
        scooterCanAddSocialPage: true,
        requireGpsOnTreatment: false,
        allowOfflineQueue: true,
        defaultScooterSort: 'nearest',
        telemetryIntervalSec: 30,
      });
    } else if (mode === 'strict') {
      onChange({
        ...settings,
        mobileMaintenanceMode: false,
        mobileShowMapTab: true,
        mobileShowPerimeterTab: true,
        mobileShowPagesTab: true,
        mobileShowHistoryTab: true,
        mobileShowBroadcastsBanner: true,
        scooterCanQualifyInterception: false,
        qualifyAllowedRoles: {
          ...normalizeQualifyAllowedRoles(settings),
          scooter: false,
        },
        scooterRequireVideoLink: true,
        scooterRequireGpsOnCreate: true,
        requireBeforePhoto: true,
        requireAfterPhoto: true,
        requireGpsOnTreatment: true,
        scooterCanEditLocation: false,
        scooterCanAddSocialPage: false,
        telemetryEnabled: true,
        telemetryIntervalSec: 15,
      });
    } else {
      onChange({
        ...settings,
        mobileMaintenanceMode: true,
        mobileMaintenanceMessage:
          settings.mobileMaintenanceMessage ||
          'Maintenance technique en cours. Reprise imminente de la plateforme.',
      });
    }
  };

  const handleAddAction = () => {
    setActionError(null);
    const label = actionLabel.trim();
    const value = actionValue.trim();
    if (!label) {
      setActionError('Saisissez un libellé court pour le bouton.');
      return;
    }
    if (!value) {
      setActionError('Saisissez le numéro, lien ou texte de la consigne.');
      return;
    }
    if (actionKind === 'url' && !isSafeHttpUrl(value)) {
      setActionError('Le lien doit commencer par https:// ou http://');
      return;
    }
    if (actionKind === 'tel' && !/^[0-9+\-()\s]{4,30}$/.test(value)) {
      setActionError('Format de numéro invalide.');
      return;
    }
    if (customActions.length >= 10) {
      setActionError('Maximum 10 boutons personnalisés.');
      return;
    }
    const nextItem: MobileCustomAction = {
      id: makeId('act'),
      label: label.slice(0, 48),
      ...(actionLabelAr.trim() ? { labelAr: actionLabelAr.trim().slice(0, 48) } : {}),
      kind: actionKind,
      value: value.slice(0, 300),
      enabled: true,
    };
    onChange({
      ...settings,
      mobileCustomActions: [...customActions, nextItem],
    });
    setActionLabel('');
    setActionLabelAr('');
    setActionValue('');
  };

  const moveAction = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= customActions.length) return;
    const copy = [...customActions];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    onChange({ ...settings, mobileCustomActions: copy });
  };

  const handleAddChecklistItem = () => {
    const label = checkLabel.trim();
    if (!label || checklistItems.length >= 12) return;
    const nextItem: MobileChecklistItem = {
      id: makeId('chk'),
      label: label.slice(0, 90),
      ...(checkLabelAr.trim() ? { labelAr: checkLabelAr.trim().slice(0, 90) } : {}),
      required: checkRequired,
      enabled: true,
    };
    onChange({
      ...settings,
      mobileChecklistItems: [...checklistItems, nextItem],
    });
    setCheckLabel('');
    setCheckLabelAr('');
    setCheckRequired(false);
  };

  const enabledActions = customActions.filter((a) => a.enabled);
  const enabledChecklist = checklistItems.filter((c) => c.enabled);

  return (
    <form onSubmit={(e) => void onSave(e)} className="space-y-5">
      {/* Header & Quick Presets */}
      <div className="rounded-2xl border border-line bg-surface p-4 sm:p-5 space-y-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
              <Smartphone className="h-4 w-4 text-primary" />
              <span>Contrôle à distance — Application Mobile Scooter</span>
              {typeof connectedCount === 'number' && (
                <span className="rounded-md border border-emerald/30 bg-emerald/10 px-2 py-0.5 text-[11px] font-semibold text-emerald">
                  {connectedCount} connecté(s)
                </span>
              )}
            </h3>
            <p className="mt-0.5 text-xs text-muted">
              Activez ou masquez les modules, ajoutez vos propres boutons et
              checklists, et diffusez vos réglages en temps réel sur toute la
              flotte.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 w-full lg:w-auto">
            {isDirty && (
              <span className="self-start sm:self-auto rounded-md border border-amber/40 bg-amber/10 px-2.5 py-1 text-[11px] font-semibold text-amber">
                Modifications non enregistrées
              </span>
            )}
            <button
              type="submit"
              disabled={busy}
              className="inline-flex w-full sm:w-auto min-h-11 sm:min-h-10 items-center justify-center gap-2 rounded-xl bg-emerald px-4 text-xs font-bold text-white shadow-xs hover:brightness-110 disabled:opacity-50 cursor-pointer"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{busy ? 'Diffusion…' : 'Enregistrer & diffuser'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 border-t border-line pt-3">
          {[
            { id: 'standard' as const, label: 'Profil Standard' },
            { id: 'express' as const, label: 'Terrain Express' },
            { id: 'strict' as const, label: 'Contrôle Strict' },
            { id: 'maintenance' as const, label: 'Activer Maintenance' },
          ].map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => applyPreset(preset.id)}
              className={`min-h-10 sm:min-h-8 rounded-lg border px-2.5 sm:px-3 text-xs font-semibold transition cursor-pointer ${
                preset.id === 'maintenance'
                  ? 'border-ruby/35 bg-ruby/10 text-ruby hover:bg-ruby/15'
                  : 'border-line bg-canvas-soft text-ink hover:bg-surface'
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-12 items-start">
        {/* LEFT COLUMN: Controls */}
        <div className="lg:col-span-7 space-y-5">
          {/* 1. Feature Flags / Modules */}
          <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5 space-y-3">
            <h4 className="flex items-center gap-2 text-sm font-bold text-ink">
              <Zap className="h-4 w-4 text-primary" />
              <span>Modules &amp; fonctionnalités actives</span>
            </h4>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <ToggleTile
                checked={activeFlags.map}
                onChange={(v) => onChange({ ...settings, mobileShowMapTab: v })}
                icon={MapIcon}
                title="Onglet Carte"
                description="Affiche la carte interactive des anomalies et la position GPS."
              />
              <ToggleTile
                checked={activeFlags.perimeter}
                onChange={(v) =>
                  onChange({ ...settings, mobileShowPerimeterTab: v })
                }
                icon={ListChecks}
                title="Onglet Secteur"
                description="Affiche la vue par communes et circonscriptions assignées."
              />
              <ToggleTile
                checked={activeFlags.pages}
                onChange={(v) =>
                  onChange({ ...settings, mobileShowPagesTab: v })
                }
                icon={Share2}
                title="Onglet Pages sociales"
                description="Affiche les pages réseaux sociaux du secteur classées par signalements."
              />
              <ToggleTile
                checked={activeFlags.history}
                onChange={(v) =>
                  onChange({ ...settings, mobileShowHistoryTab: v })
                }
                icon={CheckSquare}
                title="Historique (Mes dossiers)"
                description="Permet à l'inspecteur de consulter ses interventions passées."
              />
              <ToggleTile
                checked={activeFlags.guide}
                onChange={(v) =>
                  onChange({ ...settings, mobileShowGuideButton: v })
                }
                icon={HelpCircle}
                title="Bouton Guide rapide"
                description="Affiche l'icône d'aide en 3 étapes dans l'en-tête mobile."
              />
              <ToggleTile
                checked={activeFlags.broadcasts}
                onChange={(v) =>
                  onChange({ ...settings, mobileShowBroadcastsBanner: v })
                }
                icon={Megaphone}
                title="Bandeaux Consignes Flotte"
                description="Affiche les messages prioritaires envoyés par l'admin."
              />
              <ToggleTile
                checked={activeFlags.biometrics}
                onChange={(v) =>
                  onChange({ ...settings, mobileEnableBiometrics: v })
                }
                icon={Fingerprint}
                title="Biométrie (Empreinte / Face ID)"
                description="Autorise le déverrouillage rapide de session sur mobile."
              />
              <ToggleTile
                checked={activeFlags.voice}
                onChange={(v) =>
                  onChange({ ...settings, mobileEnableVoiceNotes: v })
                }
                icon={Mic}
                title="Aide dictée vocale (clavier)"
                description="Indique aux agents l'utilisation du micro de leur clavier mobile pour dicter les notes."
              />
              <ToggleTile
                checked={activeFlags.presets}
                onChange={(v) =>
                  onChange({ ...settings, mobileEnableQuickPresets: v })
                }
                icon={Zap}
                title="Catégories & textes rapides"
                description="Affiche les raccourcis de saisie lors d'un signalement."
              />
              <ToggleTile
                checked={activeFlags.xl}
                onChange={(v) =>
                  onChange({ ...settings, mobileEnableXlModeToggle: v })
                }
                icon={Sun}
                title="Mode Soleil / Gros boutons"
                description="Permet d'agrandir le texte et les boutons en extérieur."
              />
              <ToggleTile
                checked={settings.scooterCanCreateAnomaly}
                onChange={(v) =>
                  onChange({ ...settings, scooterCanCreateAnomaly: v })
                }
                icon={Plus}
                title="Bouton + Signaler"
                description="Autorise la création directe d'anomalies depuis l'app."
              />
              <ToggleTile
                checked={settings.scooterCanAddSocialPage !== false}
                onChange={(v) =>
                  onChange({ ...settings, scooterCanAddSocialPage: v })
                }
                icon={Share2}
                title="Ajout de pages sociales"
                description="Autorise le scooter à ajouter une page manquante dans sa CA et commune."
              />
              <ToggleTile
                checked={normalizeQualifyAllowedRoles(settings).scooter}
                onChange={(v) =>
                  onChange({
                    ...settings,
                    scooterCanQualifyInterception: v,
                    qualifyAllowedRoles: {
                      ...normalizeQualifyAllowedRoles(settings),
                      scooter: v,
                    },
                  })
                }
                icon={ShieldAlert}
                title="Captation (« Capté ») sur scooter"
                description="Désactivé par défaut. Contrôle complet par rôle dans Options & Paramètres."
              />
              <ToggleTile
                checked={settings.scooterRequireVideoLink !== false}
                onChange={(v) =>
                  onChange({ ...settings, scooterRequireVideoLink: v })
                }
                icon={Link2}
                title="Lien vidéo obligatoire"
                description="Exige une URL HTTP/HTTPS lors du signalement scooter."
              />
              <ToggleTile
                checked={settings.scooterRequireGpsOnCreate !== false}
                onChange={(v) =>
                  onChange({ ...settings, scooterRequireGpsOnCreate: v })
                }
                icon={MapPin}
                title="GPS obligatoire au signalement"
                description="Exige des coordonnées GPS dès la création scooter."
              />
              <ToggleTile
                checked={settings.allowOfflineQueue}
                onChange={(v) =>
                  onChange({ ...settings, allowOfflineQueue: v })
                }
                icon={Smartphone}
                title="Mode hors ligne & synchro"
                description="Stocke les actions localement en zone blanche."
              />
            </div>
          </section>

          {/* 2. Branding, Maintenance & App Version */}
          <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5 space-y-3">
            <h4 className="flex items-center gap-2 text-sm font-bold text-ink">
              <Wrench className="h-4 w-4 text-amber" />
              <span>Identité, bandeau d&apos;accueil &amp; maintenance</span>
            </h4>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-ink">
                  Titre dans la barre mobile
                </label>
                <input
                  type="text"
                  maxLength={36}
                  value={settings.mobileAppTitle ?? 'Env Réseaux 16'}
                  onChange={(e) =>
                    onChange({ ...settings, mobileAppTitle: e.target.value })
                  }
                  placeholder="Env Réseaux 16"
                  className="w-full min-h-11 sm:min-h-10 rounded-xl border border-line bg-canvas-soft px-3 text-base sm:text-xs font-semibold text-ink"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-ink">
                  Version minimale APK requise
                </label>
                <input
                  type="text"
                  value={settings.mobileMinAppVersion ?? '1.0.0'}
                  onChange={(e) =>
                    onChange({
                      ...settings,
                      mobileMinAppVersion: e.target.value,
                    })
                  }
                  placeholder="1.0.0"
                  className="w-full min-h-11 sm:min-h-10 rounded-xl border border-line bg-canvas-soft px-3 font-mono-tabular text-base sm:text-xs font-semibold text-ink"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-ink">
                Bandeau d&apos;information permanent (écran Missions)
              </label>
              <input
                type="text"
                maxLength={240}
                value={settings.mobileWelcomeBanner ?? ''}
                onChange={(e) =>
                  onChange({ ...settings, mobileWelcomeBanner: e.target.value })
                }
                placeholder="Ex : Priorité propreté bord de mer cette semaine — photo avant/après nette."
                className="w-full min-h-11 sm:min-h-10 rounded-xl border border-line bg-canvas-soft px-3 text-base sm:text-xs text-ink"
              />
            </div>

            <div className="rounded-xl border border-ruby/30 bg-ruby/5 p-3 space-y-2.5">
              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <div className="flex items-center gap-2 text-xs font-bold text-ruby">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>Mode maintenance mobile (pause temporaire terrain)</span>
                </div>
                <input
                  type="checkbox"
                  checked={activeFlags.maintenance}
                  onChange={(e) =>
                    onChange({
                      ...settings,
                      mobileMaintenanceMode: e.target.checked,
                    })
                  }
                  className="h-4 w-4 accent-ruby"
                />
              </label>
              {activeFlags.maintenance && (
                <input
                  type="text"
                  maxLength={240}
                  value={settings.mobileMaintenanceMessage ?? ''}
                  onChange={(e) =>
                    onChange({
                      ...settings,
                      mobileMaintenanceMessage: e.target.value,
                    })
                  }
                  placeholder="Message affiché aux inspecteurs scooter pendant la pause…"
                  className="w-full min-h-11 sm:min-h-10 rounded-lg border border-ruby/35 bg-surface px-3 text-base sm:text-xs text-ink"
                />
              )}
            </div>
          </section>

          {/* 3. Custom Quick Actions */}
          <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="flex items-center gap-2 text-sm font-bold text-ink">
                <Phone className="h-4 w-4 text-emerald" />
                <span>Boutons d&apos;action rapides ({customActions.length}/10)</span>
              </h4>
            </div>
            <p className="text-xs text-muted">
              Ajoutez des raccourcis directement sur l&apos;app scooter : appel
              direct (permanence, chef), lien externe utile ou consigne éclair.
            </p>

            <div className="grid gap-2 sm:grid-cols-2">
              <input
                type="text"
                maxLength={48}
                placeholder="Libellé FR (ex: Permanence Wilaya)"
                value={actionLabel}
                onChange={(e) => setActionLabel(e.target.value)}
                className="min-h-11 sm:min-h-10 rounded-xl border border-line bg-canvas-soft px-3 text-base sm:text-xs text-ink"
              />
              <input
                type="text"
                maxLength={48}
                placeholder="Libellé AR (optionnel)"
                value={actionLabelAr}
                onChange={(e) => setActionLabelAr(e.target.value)}
                className="min-h-11 sm:min-h-10 rounded-xl border border-line bg-canvas-soft px-3 text-base sm:text-xs text-ink"
              />
              <select
                value={actionKind}
                onChange={(e) =>
                  setActionKind(e.target.value as 'tel' | 'url' | 'note')
                }
                className="min-h-11 sm:min-h-10 rounded-xl border border-line bg-surface px-3 text-base sm:text-xs font-semibold text-ink"
              >
                <option value="tel">Appel téléphonique (tel)</option>
                <option value="url">Lien web (http/https)</option>
                <option value="note">Consigne rapide (fenêtre texte)</option>
              </select>
              <input
                type="text"
                maxLength={300}
                placeholder={
                  actionKind === 'tel'
                    ? 'Ex: +213 21 00 00 00'
                    : actionKind === 'url'
                      ? 'Ex: https://alger.dz/guide'
                      : 'Texte affiché au clic…'
                }
                value={actionValue}
                onChange={(e) => setActionValue(e.target.value)}
                className="min-h-11 sm:min-h-10 rounded-xl border border-line bg-canvas-soft px-3 text-base sm:text-xs text-ink"
              />
            </div>
            {actionError && (
              <p className="text-xs font-semibold text-ruby">{actionError}</p>
            )}
            <button
              type="button"
              onClick={handleAddAction}
              disabled={customActions.length >= 10}
              className="inline-flex w-full sm:w-auto min-h-11 sm:min-h-9 items-center justify-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Ajouter ce bouton</span>
            </button>

            {customActions.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-line">
                {customActions.map((act, idx) => {
                  const Icon =
                    act.kind === 'tel'
                      ? Phone
                      : act.kind === 'url'
                        ? ExternalLink
                        : StickyNote;
                  return (
                    <div
                      key={act.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-canvas-soft/60 px-3 py-2 text-xs"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <Icon className="h-4 w-4 shrink-0 text-primary" />
                        <div className="min-w-0">
                          <div className="truncate font-bold text-ink">
                            {act.label}
                          </div>
                          <div className="truncate text-[11px] text-muted">
                            {act.value}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <input
                          type="checkbox"
                          checked={act.enabled}
                          title="Activer / masquer"
                          onChange={(e) =>
                            onChange({
                              ...settings,
                              mobileCustomActions: customActions.map((x) =>
                                x.id === act.id
                                  ? { ...x, enabled: e.target.checked }
                                  : x
                              ),
                            })
                          }
                          className="h-4 w-4 accent-emerald cursor-pointer mr-1"
                        />
                        <button
                          type="button"
                          onClick={() => moveAction(idx, -1)}
                          disabled={idx === 0}
                          className="inline-flex h-10 w-10 sm:h-7 sm:w-7 items-center justify-center rounded-lg border border-line bg-surface text-muted hover:text-ink disabled:opacity-30 cursor-pointer"
                          aria-label="Monter"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveAction(idx, 1)}
                          disabled={idx === customActions.length - 1}
                          className="inline-flex h-10 w-10 sm:h-7 sm:w-7 items-center justify-center rounded-lg border border-line bg-surface text-muted hover:text-ink disabled:opacity-30 cursor-pointer"
                          aria-label="Descendre"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onChange({
                              ...settings,
                              mobileCustomActions: customActions.filter(
                                (x) => x.id !== act.id
                              ),
                            })
                          }
                          className="inline-flex h-10 w-10 sm:h-7 sm:w-7 items-center justify-center rounded-lg border border-ruby/30 bg-surface text-ruby hover:bg-ruby/10 cursor-pointer"
                          aria-label="Supprimer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* 4. Dynamic Field Checklist */}
          <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5 space-y-3">
            <h4 className="flex items-center gap-2 text-sm font-bold text-ink">
              <CheckSquare className="h-4 w-4 text-primary" />
              <span>Checklist avant tournée ({checklistItems.length}/12)</span>
            </h4>
            <p className="text-xs text-muted">
              Créez vos points de vérification (batterie chargée, casque, gilet,
              connexion GPS…) affichés sur l&apos;app mobile scooter.
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              <input
                type="text"
                maxLength={90}
                placeholder="Ex : Batterie scooter > 50%"
                value={checkLabel}
                onChange={(e) => setCheckLabel(e.target.value)}
                className="min-h-11 sm:min-h-10 rounded-xl border border-line bg-canvas-soft px-3 text-base sm:text-xs text-ink"
              />
              <input
                type="text"
                maxLength={90}
                placeholder="Traduction AR (optionnelle)"
                value={checkLabelAr}
                onChange={(e) => setCheckLabelAr(e.target.value)}
                className="min-h-11 sm:min-h-10 rounded-xl border border-line bg-canvas-soft px-3 text-base sm:text-xs text-ink"
              />
            </div>
            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5">
              <label className="inline-flex min-h-10 sm:min-h-0 items-center gap-2 text-xs font-semibold text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={checkRequired}
                  onChange={(e) => setCheckRequired(e.target.checked)}
                  className="h-4 w-4 accent-emerald"
                />
                <span>Point obligatoire</span>
              </label>
              <button
                type="button"
                onClick={handleAddChecklistItem}
                disabled={!checkLabel.trim() || checklistItems.length >= 12}
                className="inline-flex w-full sm:w-auto min-h-11 sm:min-h-9 items-center justify-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Ajouter le point</span>
              </button>
            </div>

            {checklistItems.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-line">
                {checklistItems.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-canvas-soft/60 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <span className="font-bold text-ink">{item.label}</span>
                      {item.required && (
                        <span className="ms-2 rounded bg-amber/15 px-1.5 py-0.5 text-[10px] font-bold text-amber">
                          Obligatoire
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <label className="inline-flex items-center gap-1 text-[11px] text-muted cursor-pointer">
                        <input
                          type="checkbox"
                          checked={item.enabled}
                          onChange={(e) =>
                            onChange({
                              ...settings,
                              mobileChecklistItems: checklistItems.map((c) =>
                                c.id === item.id
                                  ? { ...c, enabled: e.target.checked }
                                  : c
                              ),
                            })
                          }
                          className="h-3.5 w-3.5 accent-emerald"
                        />
                        <span>Actif</span>
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          onChange({
                            ...settings,
                            mobileChecklistItems: checklistItems.filter(
                              (c) => c.id !== item.id
                            ),
                          })
                        }
                        className="inline-flex h-10 w-10 sm:h-7 sm:w-7 items-center justify-center rounded-lg border border-ruby/30 bg-surface text-ruby hover:bg-ruby/10 cursor-pointer"
                        aria-label="Supprimer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* RIGHT COLUMN: Live Mobile Preview (collapsible on phone/tablet) */}
        <aside className="lg:col-span-5 lg:sticky lg:top-4">
          <div className="rounded-2xl border border-line bg-surface p-4 sm:p-5 space-y-3">
            <button
              type="button"
              onClick={() => setShowMobilePreview((v) => !v)}
              aria-expanded={showMobilePreview}
              className="flex w-full min-h-10 items-center justify-between text-start lg:hidden cursor-pointer"
            >
              <span className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-muted">
                <Smartphone className="h-4 w-4 text-primary" />
                <span>{showMobilePreview ? 'Masquer l’aperçu mobile' : 'Afficher l’aperçu mobile'}</span>
              </span>
              <span className="inline-flex items-center gap-1.5 font-mono-tabular text-[11px] font-semibold text-muted">
                v{settings.mobileMinAppVersion ?? '1.0.0'}
                {showMobilePreview ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </span>
            </button>

            <div className="hidden lg:flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-muted">
                Aperçu en direct
              </h4>
              <span className="font-mono-tabular text-[11px] font-semibold text-muted">
                v{settings.mobileMinAppVersion ?? '1.0.0'}
              </span>
            </div>

            <div className={`${showMobilePreview ? 'block' : 'hidden'} lg:block space-y-3`}>
            {/* Phone Mockup Frame */}
            <div className="mx-auto w-full max-w-[300px] overflow-hidden rounded-[28px] border-[6px] border-[#0b1f3a] bg-canvas shadow-3">
              {/* Top App Bar */}
              <div className="flex items-center justify-between border-b border-line bg-surface px-3.5 py-2.5">
                <div className="min-w-0">
                  <div className="truncate text-xs font-extrabold text-ink">
                    {settings.mobileAppTitle || 'Env Réseaux 16'}
                  </div>
                  <div className="flex items-center gap-1 text-[10px] font-semibold text-emerald">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald" />
                    <span>En ligne · GPS prêt</span>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  {activeFlags.guide && (
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-canvas-soft text-primary">
                      <HelpCircle className="h-3.5 w-3.5" />
                    </span>
                  )}
                </div>
              </div>

              {/* Screen Body */}
              <div className="min-h-[300px] p-3 space-y-2.5 relative">
                {activeFlags.maintenance ? (
                  <div className="flex min-h-[270px] flex-col items-center justify-center rounded-2xl border border-ruby/30 bg-ruby/10 p-4 text-center">
                    <AlertTriangle className="h-8 w-8 text-ruby mb-2" />
                    <div className="text-sm font-extrabold text-ruby">
                      Maintenance en cours
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-ink">
                      {settings.mobileMaintenanceMessage ||
                        'Application temporairement en pause par l’administration.'}
                    </p>
                  </div>
                ) : (
                  <>
                    {settings.mobileWelcomeBanner?.trim() && (
                      <div className="rounded-xl border border-primary/25 bg-primary/10 px-3 py-2 text-[11px] font-semibold text-primary">
                        {settings.mobileWelcomeBanner}
                      </div>
                    )}

                    {activeFlags.broadcasts && (
                      <div className="flex items-center gap-2 rounded-xl border border-amber/35 bg-amber/10 px-2.5 py-2 text-[10.5px] font-semibold text-ink">
                        <Megaphone className="h-3.5 w-3.5 shrink-0 text-amber" />
                        <span className="truncate">Consigne flotte active</span>
                      </div>
                    )}

                    {enabledActions.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {enabledActions.slice(0, 4).map((a) => (
                          <span
                            key={a.id}
                            className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2 py-1 text-[10px] font-bold text-ink"
                          >
                            {a.kind === 'tel' ? (
                              <Phone className="h-2.5 w-2.5 text-emerald" />
                            ) : a.kind === 'url' ? (
                              <ExternalLink className="h-2.5 w-2.5 text-primary" />
                            ) : (
                              <StickyNote className="h-2.5 w-2.5 text-amber" />
                            )}
                            <span className="truncate max-w-[110px]">
                              {a.label}
                            </span>
                          </span>
                        ))}
                      </div>
                    )}

                    {enabledChecklist.length > 0 && (
                      <div className="rounded-xl border border-line bg-surface p-2.5 space-y-1">
                        <div className="text-[10px] font-extrabold uppercase text-muted">
                          Checklist ({enabledChecklist.length})
                        </div>
                        {enabledChecklist.slice(0, 3).map((c) => (
                          <div
                            key={c.id}
                            className="flex items-center gap-1.5 text-[10.5px] text-ink"
                          >
                            <CheckSquare className="h-3 w-3 shrink-0 text-emerald" />
                            <span className="truncate">{c.label}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Sample placeholder card representing Missions view */}
                    <div className="rounded-xl border border-line bg-surface p-2.5 space-y-1.5">
                      <div className="flex items-center justify-between text-[10px] font-bold">
                        <span className="text-primary">Missions du jour</span>
                        <span className="text-muted">
                          Tri :{' '}
                          {settings.defaultScooterSort === 'nearest'
                            ? 'Proximité'
                            : 'Priorité'}
                        </span>
                      </div>
                      <div className="h-2.5 w-3/4 rounded bg-canvas-soft" />
                      <div className="h-2 w-1/2 rounded bg-canvas-soft" />
                    </div>
                  </>
                )}
              </div>

              {/* Bottom Navigation Dock */}
              <div className="flex items-center justify-around border-t border-line bg-surface px-2 py-2 text-[9px] font-bold text-muted">
                <span className="flex flex-col items-center gap-0.5 text-primary">
                  <ListChecks className="h-3.5 w-3.5" />
                  <span>Missions</span>
                </span>
                {activeFlags.perimeter && (
                  <span className="flex flex-col items-center gap-0.5">
                    <CheckSquare className="h-3.5 w-3.5" />
                    <span>Secteur</span>
                  </span>
                )}
                {settings.scooterCanCreateAnomaly && !activeFlags.maintenance && (
                  <span className="-mt-4 inline-flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-white shadow-2">
                    <Plus className="h-4 w-4" />
                  </span>
                )}
                {activeFlags.map && (
                  <span className="flex flex-col items-center gap-0.5">
                    <MapIcon className="h-3.5 w-3.5" />
                    <span>Carte</span>
                  </span>
                )}
                <span className="flex flex-col items-center gap-0.5">
                  <User className="h-3.5 w-3.5" />
                  <span>Profil</span>
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 text-[11px] text-muted pt-1">
              <div className="rounded-lg border border-line bg-canvas-soft/60 px-2.5 py-2">
                <span className="block font-bold text-ink">
                  {activeFlags.biometrics ? 'Biométrie ON' : 'Biométrie OFF'}
                </span>
                <span>Empreinte / Face ID</span>
              </div>
              <div className="rounded-lg border border-line bg-canvas-soft/60 px-2.5 py-2">
                <span className="block font-bold text-ink">
                  {settings.telemetryEnabled
                    ? `GPS ${settings.telemetryIntervalSec}s`
                    : 'Télémétrie OFF'}
                </span>
                <span>Cadence de suivi</span>
              </div>
            </div>
            </div>
          </div>
        </aside>
      </div>

      {/* Live Fleet Version & Daily Checklist Compliance */}
      <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5 space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h4 className="flex items-center gap-2 text-sm font-bold text-ink">
              <CheckCircle2 className="h-4 w-4 text-emerald" />
              <span>Versions APK &amp; checklists de départ</span>
            </h4>
            <p className="mt-0.5 text-xs text-muted">
              Suivi en direct de la version installée (minimale : v{minVersion}) et
              des checklists validées par les inspecteurs scooter.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <input
              type="date"
              value={checklistDate}
              onChange={(e) => setChecklistDate(e.target.value)}
              className="flex-1 min-w-0 sm:flex-initial min-h-11 sm:min-h-9 rounded-xl border border-line bg-canvas-soft px-3 text-base sm:text-xs font-semibold text-ink"
            />
            <button
              type="button"
              onClick={() => void loadSubmissions(checklistDate)}
              disabled={loadingSubmissions}
              className="inline-flex min-h-11 sm:min-h-9 items-center justify-center gap-1.5 rounded-xl border border-line bg-canvas-soft px-3 text-xs font-semibold text-ink hover:bg-surface cursor-pointer disabled:opacity-50 shrink-0"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loadingSubmissions ? 'animate-spin' : ''}`}
              />
              <span>Actualiser</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          <div className="rounded-xl border border-line bg-canvas-soft/60 p-3">
            <div className="text-muted font-medium">Scooters suivis</div>
            <div className="mt-0.5 text-lg font-extrabold font-mono-tabular text-ink">
              {telemetryUnits.length}
            </div>
          </div>
          <div className="rounded-xl border border-line bg-canvas-soft/60 p-3">
            <div className="text-muted font-medium">En ligne / charge</div>
            <div className="mt-0.5 text-lg font-extrabold font-mono-tabular text-emerald">
              {telemetryUnits.filter((u) => u.connectionState !== 'offline').length}
            </div>
          </div>
          <div className="rounded-xl border border-line bg-canvas-soft/60 p-3">
            <div className="text-muted font-medium">Versions obsolètes</div>
            <div className="mt-0.5 text-lg font-extrabold font-mono-tabular text-amber">
              {
                telemetryUnits.filter(
                  (u) =>
                    Boolean(u.appVersion) &&
                    /^\d+\.\d+\.\d+/.test(minVersion) &&
                    compareSemver(u.appVersion!, minVersion) < 0
                ).length
              }
            </div>
          </div>
          <div className="rounded-xl border border-line bg-canvas-soft/60 p-3">
            <div className="text-muted font-medium">Checklists validées</div>
            <div className="mt-0.5 text-lg font-extrabold font-mono-tabular text-primary">
              {submissions.filter((s) => s.allRequiredOk).length}
            </div>
          </div>
        </div>

        {telemetryUnits.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line p-4 text-center text-xs text-muted">
            Aucun scooter actif remonté pour le moment.
          </p>
        ) : (
          <>
          {/* Mobile card list */}
          <div className="space-y-2.5 sm:hidden">
            {telemetryUnits.map((unit) => {
              const sub = submissionByUser.get(unit.userId);
              const version = unit.appVersion ?? sub?.appVersion ?? null;
              const isOutdated =
                Boolean(version) &&
                /^\d+\.\d+\.\d+/.test(minVersion) &&
                compareSemver(version!, minVersion) < 0;
              const isOnline = unit.connectionState !== 'offline';
              return (
                <div
                  key={unit.userId}
                  className="rounded-xl border border-line bg-canvas-soft/60 p-3 text-xs space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate font-bold text-ink">{unit.fullName}</div>
                      <div className="truncate text-[11px] text-muted">
                        @{unit.username}
                        {unit.sectionName ? ` · ${unit.sectionName}` : ''}
                      </div>
                    </div>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                        isOnline
                          ? 'border-emerald/30 bg-emerald/10 text-emerald'
                          : 'border-line bg-surface text-muted'
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          isOnline ? 'bg-emerald' : 'bg-muted'
                        }`}
                      />
                      {unit.connectionState === 'charging'
                        ? 'En charge'
                        : unit.connectionState === 'online'
                          ? 'En ligne'
                          : unit.connectionState === 'idle'
                            ? 'Veille'
                            : 'Hors ligne'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/70 pt-2">
                    <span className="font-mono-tabular">
                      {version ? (
                        <span
                          className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                            isOutdated
                              ? 'border-amber/40 bg-amber/10 text-amber'
                              : 'border-emerald/30 bg-emerald/10 text-emerald'
                          }`}
                        >
                          v{version}
                          {isOutdated ? ' · MAJ' : ''}
                        </span>
                      ) : (
                        <span className="text-[11px] text-muted">APK non remontée</span>
                      )}
                    </span>
                    {sub ? (
                      <span
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                          sub.allRequiredOk
                            ? 'border-emerald/30 bg-emerald/10 text-emerald'
                            : 'border-amber/40 bg-amber/10 text-amber'
                        }`}
                      >
                        <CheckSquare className="h-3 w-3" />
                        <span>
                          {sub.checkedIds.length} coché(s) ·{' '}
                          {new Date(sub.submittedAt).toLocaleTimeString('fr-FR', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </span>
                    ) : (
                      <span className="text-[11px] text-muted">Checklist en attente</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop table */}
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full min-w-[600px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-line text-[11px] uppercase tracking-wider text-muted">
                  <th className="py-2 pr-3 font-semibold">Inspecteur</th>
                  <th className="py-2 pr-3 font-semibold">Section</th>
                  <th className="py-2 pr-3 font-semibold">Statut</th>
                  <th className="py-2 pr-3 font-semibold">Version APK</th>
                  <th className="py-2 font-semibold">Checklist ({checklistDate})</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {telemetryUnits.map((unit) => {
                  const sub = submissionByUser.get(unit.userId);
                  const version = unit.appVersion ?? sub?.appVersion ?? null;
                  const isOutdated =
                    Boolean(version) &&
                    /^\d+\.\d+\.\d+/.test(minVersion) &&
                    compareSemver(version!, minVersion) < 0;
                  const isOnline = unit.connectionState !== 'offline';
                  return (
                    <tr key={unit.userId} className="hover:bg-canvas-soft/40">
                      <td className="py-2.5 pr-3">
                        <div className="font-bold text-ink">{unit.fullName}</div>
                        <div className="text-[11px] text-muted">@{unit.username}</div>
                      </td>
                      <td className="py-2.5 pr-3 text-muted">
                        {unit.sectionName || '—'}
                      </td>
                      <td className="py-2.5 pr-3">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                            isOnline
                              ? 'border-emerald/30 bg-emerald/10 text-emerald'
                              : 'border-line bg-canvas-soft text-muted'
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              isOnline ? 'bg-emerald' : 'bg-muted'
                            }`}
                          />
                          {unit.connectionState === 'charging'
                            ? 'En charge'
                            : unit.connectionState === 'online'
                              ? 'En ligne'
                              : unit.connectionState === 'idle'
                                ? 'Veille'
                                : 'Hors ligne'}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 font-mono-tabular">
                        {version ? (
                          <span
                            className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                              isOutdated
                                ? 'border-amber/40 bg-amber/10 text-amber'
                                : 'border-emerald/30 bg-emerald/10 text-emerald'
                            }`}
                          >
                            v{version}
                            {isOutdated ? ' · MAJ' : ''}
                          </span>
                        ) : (
                          <span className="text-muted">Non remontée</span>
                        )}
                      </td>
                      <td className="py-2.5">
                        {sub ? (
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                              sub.allRequiredOk
                                ? 'border-emerald/30 bg-emerald/10 text-emerald'
                                : 'border-amber/40 bg-amber/10 text-amber'
                            }`}
                          >
                            <CheckSquare className="h-3 w-3" />
                            <span>
                              {sub.checkedIds.length} coché(s) ·{' '}
                              {new Date(sub.submittedAt).toLocaleTimeString('fr-FR', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </span>
                        ) : (
                          <span className="text-muted">En attente</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
        )}
      </section>
    </form>
  );
};
