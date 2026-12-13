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
  onCreateAnomalyFromPage: (prefill: AnomalyModalPrefill) => void;
  onInspectPageInRegistry: (pageId: string) => void;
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
      { reported: number; treated: number; untreated: number; rate: number }
    >();
    for (const page of pages) {
      const subset = weekAnomalies.filter((a) => a.sourcePageId === page.id);
      const rep = subset.length;
      const tr = subset.filter((a) => a.status === 'treated').length;
      map.set(page.id, {
        reported: rep,
        treated: tr,
        untreated: rep - tr,
        rate: rep > 0 ? (tr / rep) * 100 : 0,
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
    if (!cleanUrl) {
      setFormError('Veuillez renseigner le lien URL de la page.');
      return;
    }
    if (!isSafeExternalUrl(cleanUrl)) {
      setFormError(
        'Le lien URL doit être une adresse http:// ou https:// valide.'
      );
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

  return (
    <div className="max-w-[1280px] mx-auto space-y-5 pb-10">
      {/* Header Summary */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">
            Base de données des Réseaux Sociaux · {weekLabel}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Annuaire des pages citoyennes et environnementales suivies par Daïra et Commune pour la collecte des signalements.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-6">
          <div className="text-right">
            <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-slate-500">
              Pages suivies
            </div>
            <div className="font-display text-2xl font-extrabold tabular-nums text-slate-900">
              {pages.length}
            </div>
          </div>
          <div className="text-right">
            <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-slate-500">
              Daïras couvertes
            </div>
            <div className="font-display text-2xl font-extrabold tabular-nums text-[#0f766e]">
              {coveredDairasCount}/14
            </div>
          </div>
          <div className="text-right">
            <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-slate-500">
              Captés réseaux
            </div>
            <div className="font-display text-2xl font-extrabold tabular-nums text-[#1d4ed8]">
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
          className="bg-white border border-blue-200 rounded-xl p-5 space-y-4 shadow-sm"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="font-display text-sm font-bold text-slate-900">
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
              <label className="block text-xs font-semibold text-slate-700 mb-1">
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
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Plateforme
              </label>
              <select
                value={formPlatform}
                onChange={(e) =>
                  setFormPlatform(e.target.value as SocialPlatform)
                }
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
              >
                {SOCIAL_PLATFORMS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Daïra / Circonscription
              </label>
              <select
                value={formCirc}
                onChange={(e) =>
                  handleFormCircChange(e.target.value as CirconscriptionId | '')
                }
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
              >
                <option value="">Wilaya d&apos;Alger (Non rattachée)</option>
                {CIRCONSCRIPTIONS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label} — {c.labelAr}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Commune
              </label>
              <select
                value={formCommune}
                onChange={(e) => setFormCommune(e.target.value)}
                disabled={!formCircMeta}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1d4ed8] disabled:bg-slate-100 disabled:text-slate-400"
              >
                <option value="">
                  {formCircMeta ? 'Toute la Daïra' : 'Wilaya (Non rattachée)'}
                </option>
                {formCircMeta?.communeDetails.map((com) => (
                  <option key={com.nameFr} value={com.nameFr}>
                    {com.nameFr} — {com.nameAr}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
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
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Identifiant / @handle
              </label>
              <input
                type="text"
                value={formHandle}
                onChange={(e) => setFormHandle(e.target.value)}
                placeholder="@page.environnement"
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Thématique / Notes
              </label>
              <input
                type="text"
                value={formFocus}
                onChange={(e) => setFormFocus(e.target.value)}
                placeholder="Déchets, voirie, éclairage..."
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
              />
            </div>
          </div>

          {formError && <p className="text-xs text-[#be123c]">{formError}</p>}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setIsFormOpen(false)}
              className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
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
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher une page, @handle, Daïra ou commune..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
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
          className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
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
          className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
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
          className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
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
            className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Réinitialiser
          </button>
        )}
      </div>

      {/* Pages Grid */}
      {filteredPages.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl py-12 px-6 text-center space-y-2">
          <Share2 className="w-7 h-7 text-slate-300 mx-auto" />
          <p className="text-sm font-semibold text-slate-900">
            Aucune page ne correspond aux filtres sélectionnés.
          </p>
          <p className="text-xs text-slate-500">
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
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="text-[11px] font-bold uppercase tracking-[0.04em] px-2 py-0.5 rounded bg-slate-100"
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
                          aria-label={`Ouvrir ${page.name}`}
                          className="p-1.5 text-slate-500 hover:text-[#1d4ed8] hover:bg-blue-50 rounded transition-colors"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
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
                    </div>
                  </div>

                  <div>
                    <h3 className="font-display text-base font-bold text-slate-900">
                      {page.name}
                    </h3>
                    {page.handle && (
                      <div className="text-xs font-mono-tabular text-slate-500">
                        {page.handle}
                      </div>
                    )}
                  </div>

                  <div className="pt-2 border-t border-slate-100 space-y-1 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500">Daïra :</span>
                      <span className="font-semibold text-slate-900">
                        {circMeta?.label ?? 'Wilaya (Non rattachée)'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500">Commune :</span>
                      <span className="font-semibold text-[#1d4ed8]">
                        {page.commune || '—'}
                      </span>
                    </div>
                  </div>

                  {page.focus && (
                    <p className="text-[11.5px] text-slate-600 leading-snug bg-slate-50 rounded-md px-2.5 py-1.5">
                      {page.focus}
                    </p>
                  )}
                </div>

                <div className="space-y-3 pt-2 border-t border-slate-100">
                  <div className="flex items-center justify-between text-xs tabular-nums">
                    <span className="text-slate-600">
                      Captés :{' '}
                      <strong className="text-slate-900">
                        {stats.reported}
                      </strong>
                    </span>
                    <span className="text-[#0f766e] font-medium">
                      Traités : <strong>{stats.treated}</strong>
                    </span>
                    <span className="font-mono-tabular font-semibold text-slate-700">
                      {stats.reported > 0
                        ? `${formatFrDecimal(stats.rate)}%`
                        : '0,0%'}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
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
                      Signaler depuis page
                    </button>
                    <button
                      type="button"
                      onClick={() => onInspectPageInRegistry(page.id)}
                      className="inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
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
