import React, { useMemo, useState } from 'react';
import {
  ExternalLink,
  Globe,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { CIRCONSCRIPTIONS, formatFrDecimal } from '../data/anomaliesData';
import {
  getSocialPlatformLabel,
  SOCIAL_PLATFORMS,
} from '../data/socialPagesData';
import {
  AnomalyRecord,
  CirconscriptionId,
  SocialPageRecord,
  SocialPlatform,
} from '../types/anomaly';
import { AnomalyModalPrefill } from './NewAnomalyModal';
import { isSafeExternalUrl } from '../utils/consentAndAnalytics';

interface SocialPagesViewProps {
  weekLabel: string;
  pages: SocialPageRecord[];
  weekAnomalies: AnomalyRecord[];
  onAddPage: (page: Omit<SocialPageRecord, 'id' | 'createdAt'>) => void;
  onUpdatePage: (page: SocialPageRecord) => void;
  onDeletePage: (id: string) => void;
  onCreateAnomalyFromPage?: (prefill: AnomalyModalPrefill) => void;
  onInspectPageInRegistry: (pageId: string) => void;
  readOnlyActions?: boolean;
  darkMode?: boolean;
  showInterceptionStats?: boolean;
  createActionLabel?: string;
}

export const SocialPagesView: React.FC<SocialPagesViewProps> = ({
  weekLabel,
  pages,
  weekAnomalies,
  onAddPage,
  onUpdatePage,
  onDeletePage,
  onCreateAnomalyFromPage,
  onInspectPageInRegistry,
  readOnlyActions = false,
  darkMode = false,
  showInterceptionStats = false,
  createActionLabel,
}) => {
  const [search, setSearch] = useState('');
  const [circFilter, setCircFilter] = useState<
    'all' | 'unassigned' | CirconscriptionId
  >('all');
  const [communeFilter, setCommuneFilter] = useState<'all' | string>('all');
  const [platformFilter, setPlatformFilter] = useState<'all' | SocialPlatform>(
    'all'
  );

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingPage, setEditingPage] = useState<SocialPageRecord | null>(null);
  const [formName, setFormName] = useState('');
  const [formHandle, setFormHandle] = useState('');
  const [formPlatform, setFormPlatform] = useState<SocialPlatform>('facebook');
  const [formUrl, setFormUrl] = useState('https://www.facebook.com/');
  const [formCirc, setFormCirc] = useState<CirconscriptionId | ''>('sidi_mhamed');
  const [formCommune, setFormCommune] = useState(
    CIRCONSCRIPTIONS[0].communes[0]
  );
  const [formFocus, setFormFocus] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const circMap = useMemo(
    () => new Map(CIRCONSCRIPTIONS.map((c) => [c.id, c])),
    []
  );

  const statsByPageId = useMemo(() => {
    const map = new Map<
      string,
      {
        reported: number;
        interceptions: number;
        converted: number;
        treated: number;
        untreated: number;
        rate: number;
      }
    >();
    for (const page of pages) {
      const subset = weekAnomalies.filter((a) => a.sourcePageId === page.id);
      const rep = subset.length;
      const tr = subset.filter((a) => a.status === 'treated').length;
      const inter = subset.filter(
        (a) => a.reportNature === 'interception' && a.status !== 'treated'
      ).length;
      const conv = subset.filter((a) => Boolean(a.qualifiedAt)).length;
      map.set(page.id, {
        reported: page.reportedCount ?? rep,
        interceptions: page.interceptionCount ?? inter,
        converted: page.convertedCount ?? conv,
        treated: page.treatedCount ?? tr,
        untreated: Math.max(0, (page.reportedCount ?? rep) - (page.treatedCount ?? tr)),
        rate:
          (page.reportedCount ?? rep) > 0
            ? ((page.treatedCount ?? tr) / (page.reportedCount ?? rep)) * 100
            : 0,
      });
    }
    return map;
  }, [pages, weekAnomalies]);

  const totalSocialAnomalies = useMemo(
    () =>
      weekAnomalies.filter((a) => Boolean(a.sourcePageId || a.sourceUrl))
        .length,
    [weekAnomalies]
  );

  const coveredDairasCount = useMemo(
    () =>
      new Set(
        pages.map((p) => p.circonscription).filter((c) => Boolean(c))
      ).size,
    [pages]
  );

  const selectedCircMeta =
    circFilter === 'all' || circFilter === 'unassigned'
      ? null
      : circMap.get(circFilter) ?? null;

  const filteredPages = useMemo(() => {
    const q = search.trim().toLowerCase();
    return pages.filter((p) => {
      if (circFilter === 'unassigned') {
        if (p.circonscription !== '') return false;
      } else if (circFilter !== 'all' && p.circonscription !== circFilter) {
        return false;
      }
      if (communeFilter !== 'all' && p.commune !== communeFilter) {
        return false;
      }
      if (platformFilter !== 'all' && p.platform !== platformFilter) {
        return false;
      }
      if (q) {
        const circMeta = p.circonscription
          ? circMap.get(p.circonscription)
          : undefined;
        const hay = [
          p.name,
          p.handle ?? '',
          p.commune,
          p.focus ?? '',
          circMeta?.label ?? 'Wilaya Non rattachée',
          circMeta?.labelAr ?? '',
          getSocialPlatformLabel(p.platform),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [pages, search, circFilter, communeFilter, platformFilter, circMap]);

  const openNewForm = () => {
    setEditingPage(null);
    setFormName('');
    setFormHandle('');
    setFormPlatform('facebook');
    setFormUrl('https://www.facebook.com/');
    setFormCirc('sidi_mhamed');
    setFormCommune(CIRCONSCRIPTIONS[0].communes[0]);
    setFormFocus('');
    setFormError(null);
    setIsFormOpen(true);
  };

  const openEditForm = (page: SocialPageRecord) => {
    setEditingPage(page);
    setFormName(page.name);
    setFormHandle(page.handle ?? '');
    setFormPlatform(page.platform);
    setFormUrl(page.pageUrl);
    setFormCirc(page.circonscription);
    setFormCommune(page.commune);
    setFormFocus(page.focus ?? '');
    setFormError(null);
    setIsFormOpen(true);
  };

  const handleFormCircChange = (nextCirc: CirconscriptionId | '') => {
    setFormCirc(nextCirc);
    if (!nextCirc) {
      setFormCommune('');
      return;
    }
    const meta = circMap.get(nextCirc);
    if (meta && !meta.communes.includes(formCommune)) {
      setFormCommune(meta.communes[0]);
    }
  };

  const handleSaveForm = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = formName.trim();
    const cleanUrl = formUrl.trim();
    if (!cleanName) {
      setFormError('Veuillez saisir le nom de la page ou du compte.');
      return;
    }
    if (!cleanUrl || !isSafeExternalUrl(cleanUrl)) {
      setFormError('Veuillez renseigner une URL http:// ou https:// valide.');
      return;
    }

    if (editingPage) {
      onUpdatePage({
        ...editingPage,
        name: cleanName,
        handle: formHandle.trim() || undefined,
        platform: formPlatform,
        pageUrl: cleanUrl,
        circonscription: formCirc,
        commune: formCommune,
        focus: formFocus.trim() || undefined,
      });
    } else {
      onAddPage({
        name: cleanName,
        handle: formHandle.trim() || undefined,
        platform: formPlatform,
        pageUrl: cleanUrl,
        circonscription: formCirc,
        commune: formCommune,
        focus: formFocus.trim() || undefined,
        active: true,
      });
    }
    setIsFormOpen(false);
  };

  const formCircMeta = formCirc ? circMap.get(formCirc) ?? null : null;

  const hasFilters =
    search !== '' ||
    circFilter !== 'all' ||
    communeFilter !== 'all' ||
    platformFilter !== 'all';

  const labelCls = darkMode
    ? 'block text-xs font-semibold text-slate-200 mb-1'
    : 'block text-xs font-semibold text-slate-700 mb-1';
  const fieldCls = darkMode
    ? 'w-full px-3 py-2 text-xs bg-[#07111f] text-slate-100 border border-slate-700 rounded-lg placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500 disabled:opacity-50'
    : 'w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1d4ed8] disabled:bg-slate-100 disabled:text-slate-400';
  const filterSelectCls = darkMode
    ? 'px-3 py-2 text-xs bg-[#07111f] text-slate-100 border border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500'
    : 'px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]';

  return (
    <div className="max-w-[1280px] mx-auto space-y-5 pb-10">
      {/* Header Summary */}
      <div
        className={`rounded-xl border p-5 flex flex-wrap items-center justify-between gap-4 ${
          darkMode
            ? 'bg-[#0f2036] border-slate-800 text-slate-100'
            : 'bg-white border-slate-200'
        }`}
      >
        <div>
          <h2
            className={`font-display text-lg font-bold ${
              darkMode ? 'text-slate-100' : 'text-slate-900'
            }`}
          >
            Base de données des Réseaux Sociaux · {weekLabel}
          </h2>
          <p
            className={`text-xs mt-0.5 ${
              darkMode ? 'text-slate-400' : 'text-slate-500'
            }`}
          >
            Annuaire des pages citoyennes et environnementales suivies par Daïra et Commune pour la collecte des signalements.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-6">
          <div className="text-right">
            <div
              className={`text-[11px] font-semibold uppercase tracking-[0.04em] ${
                darkMode ? 'text-slate-400' : 'text-slate-500'
              }`}
            >
              Pages suivies
            </div>
            <div
              className={`font-display text-2xl font-extrabold tabular-nums ${
                darkMode ? 'text-slate-100' : 'text-slate-900'
              }`}
            >
              {pages.length}
            </div>
          </div>
          <div className="text-right">
            <div
              className={`text-[11px] font-semibold uppercase tracking-[0.04em] ${
                darkMode ? 'text-slate-400' : 'text-slate-500'
              }`}
            >
              Daïras couvertes
            </div>
            <div
              className={`font-display text-2xl font-extrabold tabular-nums ${
                darkMode ? 'text-emerald-400' : 'text-[#0f766e]'
              }`}
            >
              {coveredDairasCount}/14
            </div>
          </div>
          <div className="text-right">
            <div
              className={`text-[11px] font-semibold uppercase tracking-[0.04em] ${
                darkMode ? 'text-slate-400' : 'text-slate-500'
              }`}
            >
              Captés réseaux
            </div>
            <div
              className={`font-display text-2xl font-extrabold tabular-nums ${
                darkMode ? 'text-sky-400' : 'text-[#1d4ed8]'
              }`}
            >
              {totalSocialAnomalies}
            </div>
          </div>
          <button
            type="button"
            onClick={openNewForm}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1d4ed8] hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Ajouter une page
          </button>
        </div>
      </div>

      {/* Add / Edit Form Panel */}
      {isFormOpen && (
        <form
          onSubmit={handleSaveForm}
          className={`rounded-xl border p-5 space-y-4 shadow-sm ${
            darkMode
              ? 'bg-[#0f2036] border-sky-500/40 text-slate-100'
              : 'bg-white border-blue-200'
          }`}
        >
          <div
            className={`flex items-center justify-between border-b pb-3 ${
              darkMode ? 'border-slate-800' : 'border-slate-100'
            }`}
          >
            <h3
              className={`font-display text-sm font-bold ${
                darkMode ? 'text-slate-100' : 'text-slate-900'
              }`}
            >
              {editingPage
                ? `Modifier la page : ${editingPage.name}`
                : 'Enregistrer une nouvelle page réseau social'}
            </h3>
            <button
              type="button"
              onClick={() => setIsFormOpen(false)}
              aria-label="Fermer le formulaire"
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div>
              <label className={labelCls}>
                Nom de la page *
              </label>
              <input
                type="text"
                value={formName}
                onChange={(e) => {
                  setFormName(e.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder="Ex. Alger Propre & Vert"
                className={fieldCls}
              />
            </div>

            <div>
              <label className={labelCls}>
                Plateforme
              </label>
              <select
                value={formPlatform}
                onChange={(e) =>
                  setFormPlatform(e.target.value as SocialPlatform)
                }
                className={fieldCls}
              >
                {SOCIAL_PLATFORMS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelCls}>
                Daïra / Circonscription{readOnlyActions ? ' *' : ''}
              </label>
              <select
                value={formCirc}
                onChange={(e) =>
                  handleFormCircChange(e.target.value as CirconscriptionId | '')
                }
                className={fieldCls}
              >
                {!readOnlyActions && (
                  <option value="">Wilaya d&apos;Alger (Non rattachée)</option>
                )}
                {CIRCONSCRIPTIONS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label} — {c.labelAr}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelCls}>
                Commune{readOnlyActions ? ' *' : ''}
              </label>
              <select
                value={formCommune}
                onChange={(e) => setFormCommune(e.target.value)}
                disabled={!formCircMeta}
                className={fieldCls}
              >
                {!readOnlyActions && (
                  <option value="">
                    {formCircMeta ? 'Toute la Daïra' : 'Wilaya (Non rattachée)'}
                  </option>
                )}
                {formCircMeta?.communeDetails.map((com) => (
                  <option key={com.nameFr} value={com.nameFr}>
                    {com.nameFr} — {com.nameAr}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className={labelCls}>
                Lien URL de la page *
              </label>
              <input
                type="url"
                value={formUrl}
                onChange={(e) => {
                  setFormUrl(e.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder="https://www.facebook.com/..."
                className={fieldCls}
              />
            </div>

            <div>
              <label className={labelCls}>
                Identifiant / @handle
              </label>
              <input
                type="text"
                value={formHandle}
                onChange={(e) => setFormHandle(e.target.value)}
                placeholder="@page.environnement"
                className={fieldCls}
              />
            </div>

            <div>
              <label className={labelCls}>
                Thématique / Notes
              </label>
              <input
                type="text"
                value={formFocus}
                onChange={(e) => setFormFocus(e.target.value)}
                placeholder="Déchets, voirie, éclairage..."
                className={fieldCls}
              />
            </div>
          </div>

          {formError && (
            <p className={`text-xs ${darkMode ? 'text-rose-400' : 'text-[#be123c]'}`}>
              {formError}
            </p>
          )}

          <div
            className={`flex items-center justify-end gap-2 pt-2 border-t ${
              darkMode ? 'border-slate-800' : 'border-slate-100'
            }`}
          >
            <button
              type="button"
              onClick={() => setIsFormOpen(false)}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg cursor-pointer ${
                darkMode
                  ? 'text-slate-200 bg-slate-800 hover:bg-slate-700'
                  : 'text-slate-700 bg-slate-100 hover:bg-slate-200'
              }`}
            >
              Annuler
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-[#1d4ed8] hover:bg-blue-800 rounded-lg cursor-pointer"
            >
              {editingPage ? 'Enregistrer les modifications' : 'Ajouter à la base'}
            </button>
          </div>
        </form>
      )}

      {/* Filter Bar */}
      <div
        className={`rounded-xl border p-4 flex flex-wrap items-center gap-3 ${
          darkMode
            ? 'bg-[#0f2036] border-slate-800 text-slate-100'
            : 'bg-white border-slate-200'
        }`}
      >
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher une page, @handle, Daïra ou commune..."
            className={`w-full pl-9 pr-3 py-2 text-xs rounded-lg border focus:outline-none focus:ring-2 ${
              darkMode
                ? 'bg-[#07111f] text-slate-100 border-slate-700 placeholder:text-slate-500 focus:ring-sky-500'
                : 'bg-slate-50 border-slate-200 focus:bg-white focus:ring-[#1d4ed8]'
            }`}
          />
        </div>

        <select
          value={circFilter}
          onChange={(e) => {
            const nextCirc = e.target.value as
              | 'all'
              | 'unassigned'
              | CirconscriptionId;
            setCircFilter(nextCirc);
            if (nextCirc === 'unassigned') {
              setCommuneFilter('all');
            } else if (nextCirc !== 'all') {
              const meta = circMap.get(nextCirc);
              if (
                communeFilter !== 'all' &&
                !(meta?.communes.includes(communeFilter) ?? false)
              ) {
                setCommuneFilter('all');
              }
            }
          }}
          aria-label="Filtrer par Daïra"
          className={filterSelectCls}
        >
          <option value="all">Toutes Daïras (14)</option>
          <option value="unassigned">Wilaya / Non rattachées</option>
          {CIRCONSCRIPTIONS.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label} — {c.labelAr}
            </option>
          ))}
        </select>

        <select
          value={communeFilter}
          onChange={(e) => setCommuneFilter(e.target.value)}
          aria-label="Filtrer par commune"
          className={filterSelectCls}
        >
          <option value="all">
            {selectedCircMeta
              ? `Toutes communes (${selectedCircMeta.communeDetails.length})`
              : 'Toutes communes (57)'}
          </option>
          {selectedCircMeta
            ? selectedCircMeta.communeDetails.map((com) => (
                <option key={com.nameFr} value={com.nameFr}>
                  {com.nameFr} — {com.nameAr}
                </option>
              ))
            : CIRCONSCRIPTIONS.map((c) => (
                <optgroup key={c.id} label={`${c.label} — ${c.labelAr}`}>
                  {c.communeDetails.map((com) => (
                    <option key={`${c.id}-${com.nameFr}`} value={com.nameFr}>
                      {com.nameFr} — {com.nameAr}
                    </option>
                  ))}
                </optgroup>
              ))}
        </select>

        <select
          value={platformFilter}
          onChange={(e) =>
            setPlatformFilter(e.target.value as 'all' | SocialPlatform)
          }
          aria-label="Filtrer par plateforme"
          className={filterSelectCls}
        >
          <option value="all">Toutes plateformes</option>
          {SOCIAL_PLATFORMS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>

        {hasFilters && (
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setCircFilter('all');
              setCommuneFilter('all');
              setPlatformFilter('all');
            }}
            className={`inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium cursor-pointer ${
              darkMode
                ? 'text-slate-300 hover:text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Réinitialiser
          </button>
        )}
      </div>

      {/* Pages Grid */}
      {filteredPages.length === 0 ? (
        <div
          className={`rounded-xl border py-12 px-6 text-center space-y-2 ${
            darkMode
              ? 'bg-[#0f2036] border-slate-800 text-slate-100'
              : 'bg-white border-slate-200'
          }`}
        >
          <Share2
            className={`w-7 h-7 mx-auto ${
              darkMode ? 'text-slate-600' : 'text-slate-300'
            }`}
          />
          <p
            className={`text-sm font-semibold ${
              darkMode ? 'text-slate-100' : 'text-slate-900'
            }`}
          >
            Aucune page ne correspond aux filtres sélectionnés.
          </p>
          <p className={`text-xs ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
            Ajoutez une nouvelle page pour couvrir cette Daïra ou commune.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredPages.map((page) => {
            const circMeta = page.circonscription
              ? circMap.get(page.circonscription)
              : undefined;
            const stats = statsByPageId.get(page.id) ?? {
              reported: 0,
              interceptions: 0,
              converted: 0,
              treated: 0,
              untreated: 0,
              rate: 0,
            };
            const platformMeta =
              SOCIAL_PLATFORMS.find((p) => p.id === page.platform) ??
              SOCIAL_PLATFORMS[4];

            return (
              <article
                key={page.id}
                className={`rounded-xl border p-5 flex flex-col justify-between gap-4 ${
                  darkMode
                    ? 'bg-[#0f2036] border-slate-800 text-slate-100'
                    : 'bg-white border-slate-200'
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-[11px] font-bold uppercase tracking-[0.04em] px-2 py-0.5 rounded ${
                        darkMode ? 'bg-slate-800' : 'bg-slate-100'
                      }`}
                      style={{ color: platformMeta.color }}
                    >
                      {platformMeta.label}
                    </span>
                    <div className="flex items-center gap-1">
                      {isSafeExternalUrl(page.pageUrl) && (
                        <a
                          href={page.pageUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Ouvrir la page"
                          className={`p-1.5 rounded transition-colors ${
                            darkMode
                              ? 'text-slate-300 hover:text-sky-400 hover:bg-slate-800'
                              : 'text-slate-500 hover:text-[#1d4ed8] hover:bg-blue-50'
                          }`}
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                      {!readOnlyActions && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditForm(page)}
                            title="Modifier"
                            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded transition-colors cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeletePage(page.id)}
                            title="Supprimer"
                            className="p-1.5 text-slate-400 hover:text-[#be123c] hover:bg-rose-50 rounded transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  <div>
                    <h3
                      className={`font-display text-base font-bold ${
                        darkMode ? 'text-slate-100' : 'text-slate-900'
                      }`}
                    >
                      {page.name}
                    </h3>
                    {page.handle && (
                      <div
                        className={`text-xs font-mono-tabular ${
                          darkMode ? 'text-slate-400' : 'text-slate-500'
                        }`}
                      >
                        {page.handle}
                      </div>
                    )}
                  </div>

                  <div
                    className={`pt-2 border-t space-y-1 text-xs ${
                      darkMode ? 'border-slate-800' : 'border-slate-100'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={darkMode ? 'text-slate-400' : 'text-slate-500'}>
                        Daïra :
                      </span>
                      <span
                        className={`font-semibold ${
                          darkMode ? 'text-slate-100' : 'text-slate-900'
                        }`}
                      >
                        {circMeta?.label ?? 'Wilaya (Non rattachée)'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className={darkMode ? 'text-slate-400' : 'text-slate-500'}>
                        Commune :
                      </span>
                      <span
                        className={`font-semibold ${
                          darkMode ? 'text-sky-400' : 'text-[#1d4ed8]'
                        }`}
                      >
                        {page.commune || '—'}
                      </span>
                    </div>
                  </div>

                  {page.focus && (
                    <p
                      className={`text-[11.5px] leading-snug rounded-md px-2.5 py-1.5 ${
                        darkMode
                          ? 'bg-[#07111f] text-slate-300'
                          : 'bg-slate-50 text-slate-600'
                      }`}
                    >
                      {page.focus}
                    </p>
                  )}
                </div>

                <div
                  className={`space-y-3 pt-2 border-t ${
                    darkMode ? 'border-slate-800' : 'border-slate-100'
                  }`}
                >
                  {showInterceptionStats ? (
                    <div className="grid grid-cols-3 gap-2 text-center text-[11px] tabular-nums">
                      <div
                        className={`rounded-md px-2 py-1.5 ${
                          darkMode ? 'bg-[#07111f]' : 'bg-amber-50'
                        }`}
                      >
                        <div className={darkMode ? 'text-slate-400' : 'text-amber-800'}>
                          Interceptions
                        </div>
                        <div
                          className={`font-mono text-sm font-bold ${
                            darkMode ? 'text-amber-400' : 'text-amber-700'
                          }`}
                        >
                          {stats.interceptions}
                        </div>
                      </div>
                      <div
                        className={`rounded-md px-2 py-1.5 ${
                          darkMode ? 'bg-[#07111f]' : 'bg-sky-50'
                        }`}
                      >
                        <div className={darkMode ? 'text-slate-400' : 'text-sky-800'}>
                          Converties
                        </div>
                        <div
                          className={`font-mono text-sm font-bold ${
                            darkMode ? 'text-sky-400' : 'text-sky-700'
                          }`}
                        >
                          {stats.converted}
                        </div>
                      </div>
                      <div
                        className={`rounded-md px-2 py-1.5 ${
                          darkMode ? 'bg-[#07111f]' : 'bg-emerald-50'
                        }`}
                      >
                        <div className={darkMode ? 'text-slate-400' : 'text-emerald-800'}>
                          Traitées
                        </div>
                        <div
                          className={`font-mono text-sm font-bold ${
                            darkMode ? 'text-emerald-400' : 'text-emerald-700'
                          }`}
                        >
                          {stats.treated}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between text-xs tabular-nums">
                      <span className={darkMode ? 'text-slate-300' : 'text-slate-600'}>
                        Captés :{' '}
                        <strong className={darkMode ? 'text-white' : 'text-slate-900'}>
                          {stats.reported}
                        </strong>
                      </span>
                      <span
                        className={`font-medium ${
                          darkMode ? 'text-emerald-400' : 'text-[#0f766e]'
                        }`}
                      >
                        Traités : <strong>{stats.treated}</strong>
                      </span>
                      <span
                        className={`font-mono-tabular font-semibold ${
                          darkMode ? 'text-slate-300' : 'text-slate-700'
                        }`}
                      >
                        {stats.reported > 0
                          ? `${formatFrDecimal(stats.rate)}%`
                          : '0,0%'}
                      </span>
                    </div>
                  )}

                  <div className="flex items-center gap-2">
                    {onCreateAnomalyFromPage ? (
                      <button
                        type="button"
                        onClick={() =>
                          onCreateAnomalyFromPage({
                            ...(page.circonscription
                              ? { circonscription: page.circonscription }
                              : {}),
                            ...(page.commune ? { commune: page.commune } : {}),
                            sourcePageId: page.id,
                            sourcePlatform: page.platform,
                            sourceUrl: page.pageUrl,
                          })
                        }
                        className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold text-white bg-[#1d4ed8] hover:bg-blue-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        {createActionLabel || 'Signaler depuis page'}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => onInspectPageInRegistry(page.id)}
                      className={`inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold border rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                        darkMode
                          ? 'text-slate-200 bg-[#07111f] hover:bg-slate-800 border-slate-700'
                          : 'text-slate-700 bg-slate-50 hover:bg-slate-100 border-slate-200'
                      }`}
                    >
                      <Globe className="w-3.5 h-3.5" />
                      Registre ({stats.reported})
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
