import React, { useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Globe,
  Loader2,
  Plus,
  Search,
  Send,
  Share2,
  WifiOff,
  X,
} from 'lucide-react';
import { CIRCONSCRIPTIONS } from '../../data/anomaliesData';
import {
  getSocialPlatformLabel,
  SOCIAL_PLATFORMS,
} from '../../data/socialPagesData';
import { useI18n } from '../../i18n';
import type {
  AnomalyRecord,
  CirconscriptionId,
  SocialPageRecord,
  SocialPlatform,
  WeekId,
} from '../../types/anomaly';
import { api, ApiError, type EffectiveScopePayload } from '../../utils/api';
import { isSafeExternalUrl } from '../../utils/consentAndAnalytics';
import {
  detectSocialPlatformFromUrl,
  ensureHttpScheme,
  filterSocialPagesForScope,
  formatDisplayUrl,
  getSocialPageCountsForPeriod,
  normalizeSocialPageUrlClient,
} from '../../utils/socialPageHelpers';

interface ScooterSocialPagesTabProps {
  socialPages: SocialPageRecord[];
  anomalies: AnomalyRecord[];
  scope: EffectiveScopePayload | null;
  currentWeek: WeekId;
  online: boolean;
  xlMode?: boolean;
  canCreateAnomaly: boolean;
  canAddPage: boolean;
  onReportFromPage: (page: SocialPageRecord) => void;
  onPageAdded: (page: SocialPageRecord) => Promise<void> | void;
}

type PeriodMode = 'all' | 'week';

export const ScooterSocialPagesTab: React.FC<ScooterSocialPagesTabProps> = ({
  socialPages,
  anomalies,
  scope,
  currentWeek,
  online,
  xlMode = false,
  canCreateAnomaly,
  canAddPage,
  onReportFromPage,
  onPageAdded,
}) => {
  const { lang } = useI18n();
  const isAr = lang === 'ar';
  const reduceMotion = useReducedMotion();

  const [period, setPeriod] = useState<PeriodMode>('all');
  const [search, setSearch] = useState('');
  const [selectedCirc, setSelectedCirc] = useState<'all' | CirconscriptionId>(
    'all'
  );
  const [selectedCommune, setSelectedCommune] = useState<'all' | string>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Add page bottom-sheet state
  const [showAddSheet, setShowAddSheet] = useState(false);
  const [formUrl, setFormUrl] = useState('');
  const [formName, setFormName] = useState('');
  const [formPlatform, setFormPlatform] = useState<SocialPlatform>('facebook');
  const [platformTouched, setPlatformTouched] = useState(false);
  const [formHandle, setFormHandle] = useState('');
  const [formFocus, setFormFocus] = useState('');
  const [formCirc, setFormCirc] = useState<CirconscriptionId | ''>('');
  const [formCommune, setFormCommune] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const circMap = useMemo(
    () => new Map(CIRCONSCRIPTIONS.map((c) => [c.id, c])),
    []
  );

  // Assigned CA & communes strictly derived from active scope
  const assignedCircs = useMemo(() => {
    if (!scope) return [];
    if (scope.all) return CIRCONSCRIPTIONS;
    return CIRCONSCRIPTIONS.filter((c) =>
      scope.circonscriptions.includes(c.id)
    );
  }, [scope]);

  const assignedCommunesByCirc = useMemo(() => {
    const map = new Map<CirconscriptionId, string[]>();
    if (!scope) return map;
    for (const c of assignedCircs) {
      const list = scope.all
        ? c.communes
        : c.communes.filter((com) => scope.communes.includes(com));
      if (list.length > 0) {
        map.set(c.id, list);
      }
    }
    return map;
  }, [assignedCircs, scope]);

  const hasAssignedTerritory = useMemo(() => {
    if (!scope) return false;
    if (scope.all) return true;
    return (
      scope.circonscriptions.length > 0 && scope.communes.length > 0
    );
  }, [scope]);

  const availableFilterCommunes = useMemo(() => {
    if (selectedCirc !== 'all') {
      return assignedCommunesByCirc.get(selectedCirc) ?? [];
    }
    const list: string[] = [];
    for (const c of assignedCircs) {
      for (const com of assignedCommunesByCirc.get(c.id) ?? []) {
        if (!list.includes(com)) list.push(com);
      }
    }
    return list;
  }, [selectedCirc, assignedCircs, assignedCommunesByCirc]);

  useEffect(() => {
    if (
      selectedCommune !== 'all' &&
      !availableFilterCommunes.includes(selectedCommune)
    ) {
      setSelectedCommune('all');
    }
  }, [availableFilterCommunes, selectedCommune]);

  // Scoped pages (strictly CA + commune matched, active only)
  const scopedPages = useMemo(
    () => filterSocialPagesForScope(socialPages, scope),
    [socialPages, scope]
  );

  const rankedPages = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedPages
      .filter((p) => {
        if (selectedCirc !== 'all' && p.circonscription !== selectedCirc) {
          return false;
        }
        if (selectedCommune !== 'all' && p.commune !== selectedCommune) {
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
            p.pageUrl,
            p.focus ?? '',
            circMeta?.label ?? '',
            circMeta?.labelAr ?? '',
            getSocialPlatformLabel(p.platform),
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .map((page) => ({
        page,
        stats: getSocialPageCountsForPeriod(
          page,
          period,
          currentWeek,
          anomalies
        ),
      }))
      .sort(
        (a, b) =>
          b.stats.reported - a.stats.reported ||
          b.stats.untreated - a.stats.untreated ||
          a.page.name.localeCompare(b.page.name, isAr ? 'ar' : 'fr')
      );
  }, [
    scopedPages,
    search,
    selectedCirc,
    selectedCommune,
    period,
    currentWeek,
    anomalies,
    circMap,
    isAr,
  ]);

  const totalReportsInView = useMemo(
    () => rankedPages.reduce((sum, entry) => sum + entry.stats.reported, 0),
    [rankedPages]
  );

  const perimeterSummaryText = useMemo(() => {
    if (!hasAssignedTerritory) {
      return isAr
        ? 'لا توجد دائرة أو بلدية مسندة حالياً'
        : 'Aucune CA ni commune affectée pour le moment';
    }
    if (scope?.all) {
      return isAr
        ? 'عرض إشرافي لكل الدوائر والبلديات المسندة'
        : 'Aperçu administrateur · pages rattachées aux CA et communes';
    }
    const circLabels = assignedCircs
      .map((c) => (isAr ? c.labelAr : c.label))
      .join(' · ');
    const comCount = availableFilterCommunes.length;
    if (comCount === 1) {
      return `${circLabels} · ${availableFilterCommunes[0]}`;
    }
    return isAr
      ? `${circLabels} · ${comCount} بلديات`
      : `${circLabels} · ${comCount} communes affectées`;
  }, [
    hasAssignedTerritory,
    scope,
    assignedCircs,
    availableFilterCommunes,
    isAr,
  ]);

  useEffect(() => {
    if (!copiedId) return;
    const timer = window.setTimeout(() => setCopiedId(null), 2000);
    return () => window.clearTimeout(timer);
  }, [copiedId]);

  useEffect(() => {
    if (!toastMsg) return;
    const timer = window.setTimeout(() => setToastMsg(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toastMsg]);

  const handleCopyUrl = async (page: SocialPageRecord) => {
    if (!isSafeExternalUrl(page.pageUrl)) return;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(page.pageUrl);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = page.pageUrl;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopiedId(page.id);
      setToastMsg(isAr ? 'تم نسخ رابط الصفحة' : 'Lien copié dans le presse-papiers');
    } catch {
      setToastMsg(
        isAr ? 'تعذر نسخ الرابط تلقائياً' : 'Impossible de copier le lien automatiquement'
      );
    }
  };

  // Add page modal helpers
  const formCircOptions = assignedCircs;
  const formCommuneOptions = useMemo(() => {
    if (!formCirc) return [];
    return assignedCommunesByCirc.get(formCirc) ?? [];
  }, [formCirc, assignedCommunesByCirc]);

  const openAddSheet = () => {
    const defaultCirc: CirconscriptionId | '' =
      selectedCirc !== 'all'
        ? selectedCirc
        : assignedCircs[0]?.id ?? '';
    const defaultComs = defaultCirc
      ? assignedCommunesByCirc.get(defaultCirc) ?? []
      : [];
    const defaultCommune =
      selectedCommune !== 'all' && defaultComs.includes(selectedCommune)
        ? selectedCommune
        : defaultComs[0] ?? '';

    setFormUrl('');
    setFormName('');
    setFormPlatform('facebook');
    setPlatformTouched(false);
    setFormHandle('');
    setFormFocus('');
    setFormCirc(defaultCirc);
    setFormCommune(defaultCommune);
    setFormError(null);
    setShowAddSheet(true);
  };

  const handleFormUrlChange = (nextVal: string) => {
    setFormUrl(nextVal);
    if (formError) setFormError(null);
    if (!platformTouched) {
      const detected = detectSocialPlatformFromUrl(nextVal);
      if (detected) setFormPlatform(detected);
    }
  };

  const liveDuplicatePage = useMemo(() => {
    const normalized = normalizeSocialPageUrlClient(formUrl);
    if (!normalized || normalized.length < 6) return null;
    return (
      socialPages.find(
        (p) => normalizeSocialPageUrlClient(p.pageUrl) === normalized
      ) ?? null
    );
  }, [formUrl, socialPages]);

  const handleFormCircChange = (nextCirc: CirconscriptionId) => {
    setFormCirc(nextCirc);
    const nextComs = assignedCommunesByCirc.get(nextCirc) ?? [];
    setFormCommune(nextComs[0] ?? '');
  };

  const handleSubmitNewPage = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!online) {
      setFormError(
        isAr
          ? 'يلزم الاتصال بالإنترنت لإضافة صفحة جديدة.'
          : 'Connexion requise pour ajouter une page.'
      );
      return;
    }

    const trimmedName = formName.trim();
    const normalizedUrl = ensureHttpScheme(formUrl);
    if (trimmedName.length < 2) {
      setFormError(
        isAr
          ? 'يرجى إدخال اسم الصفحة (حرفان على الأقل).'
          : 'Veuillez saisir le nom de la page (2 caractères minimum).'
      );
      return;
    }
    if (!isSafeExternalUrl(normalizedUrl)) {
      setFormError(
        isAr
          ? 'يرجى إدخال رابط صحيح يبدأ بـ https:// أو http://'
          : 'Veuillez saisir une URL valide (http:// ou https://).'
      );
      return;
    }
    if (!formCirc || !formCommune) {
      setFormError(
        isAr
          ? 'يجب تحديد الدائرة والبلدية المسندة لك.'
          : 'La CA et la commune affectées sont obligatoires.'
      );
      return;
    }
    if (liveDuplicatePage) {
      setFormError(
        isAr
          ? `هذه الصفحة موجودة بالفعل (${liveDuplicatePage.name}).`
          : `Cette page existe déjà (${liveDuplicatePage.name}${
              liveDuplicatePage.commune ? ` · ${liveDuplicatePage.commune}` : ''
            }).`
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.createSocialPage({
        name: trimmedName,
        handle: formHandle.trim() || undefined,
        platform: formPlatform,
        pageUrl: normalizedUrl,
        circonscription: formCirc,
        commune: formCommune,
        focus: formFocus.trim() || undefined,
        active: true,
      });
      await onPageAdded(res.page);
      setShowAddSheet(false);
      setToastMsg(
        isAr
          ? 'تمت إضافة الصفحة بنجاح ضمن قطاعك'
          : 'Page ajoutée à votre secteur'
      );
    } catch (err) {
      if (err instanceof ApiError) {
        setFormError(err.message);
      } else {
        setFormError(
          isAr
            ? 'تعذر حفظ الصفحة الآن. يرجى المحاولة مجدداً.'
            : 'Impossible d’enregistrer la page pour le moment.'
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      aria-label={isAr ? 'صفحات الشبكات الاجتماعية' : 'Pages réseaux sociaux'}
      className="w-full min-w-0 max-w-full overflow-x-clip space-y-3.5 sm:space-y-4"
    >
      {/* Feedback banner */}
      {toastMsg && (
        <div
          role="status"
          className="flex w-full min-w-0 items-center justify-between gap-2 rounded-xl border border-emerald/35 bg-emerald/10 px-3.5 py-2.5 text-xs font-semibold text-emerald"
        >
          <span className="inline-flex min-w-0 items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span className="truncate">{toastMsg}</span>
          </span>
          <button
            type="button"
            onClick={() => setToastMsg(null)}
            aria-label={isAr ? 'إغلاق' : 'Fermer'}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg hover:bg-emerald/15 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Header */}
      <div className="w-full min-w-0 max-w-full overflow-hidden rounded-2xl border border-line bg-surface p-3.5 sm:p-5">
        <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1 space-y-1">
            <h2
              className={`font-display font-bold tracking-tight text-ink ${
                xlMode ? 'text-xl' : 'text-[17px] sm:text-lg'
              }`}
            >
              {isAr ? 'صفحات الشبكات الاجتماعية' : 'Pages réseaux sociaux'}
            </h2>
            <p className="break-words text-xs text-muted leading-relaxed">
              {perimeterSummaryText}
            </p>
            <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 pt-0.5 text-xs text-muted">
              <span>
                <span className="font-mono-tabular font-semibold text-ink">
                  {rankedPages.length}
                </span>{' '}
                {isAr
                  ? rankedPages.length === 1
                    ? 'صفحة'
                    : 'صفحات'
                  : rankedPages.length > 1
                    ? 'pages'
                    : 'page'}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <span className="font-mono-tabular font-semibold text-ink">
                  {totalReportsInView}
                </span>{' '}
                {period === 'all'
                  ? isAr
                    ? 'تبليغ (الإجمالي)'
                    : totalReportsInView > 1
                      ? 'signalements au total'
                      : 'signalement au total'
                  : isAr
                    ? 'تبليغ هذا الأسبوع'
                    : totalReportsInView > 1
                      ? 'signalements cette semaine'
                      : 'signalement cette semaine'}
              </span>
            </p>
          </div>

          {canAddPage && hasAssignedTerritory && (
            <button
              type="button"
              onClick={openAddSheet}
              className="inline-flex min-h-11 w-full shrink-0 whitespace-nowrap items-center justify-center gap-2 rounded-xl bg-primary-solid px-4 text-xs font-bold text-white shadow-xs transition-[filter,transform] duration-150 hover:brightness-110 active:scale-[0.98] motion-reduce:transition-none cursor-pointer sm:w-auto"
            >
              <Plus className="h-4 w-4 shrink-0" strokeWidth={2.2} />
              <span>{isAr ? 'إضافة صفحة' : 'Ajouter une page'}</span>
            </button>
          )}
        </div>

        {/* Period Toggle & Search */}
        <div className="mt-3.5 flex min-w-0 flex-col gap-2.5 sm:mt-4 sm:flex-row sm:items-center sm:gap-3">
          <div
            role="group"
            aria-label={isAr ? 'فترة الترتيب' : 'Période de classement'}
            className="grid w-full shrink-0 grid-cols-2 gap-1 rounded-xl bg-canvas-soft p-1 sm:w-auto"
          >
            <button
              type="button"
              aria-pressed={period === 'all'}
              onClick={() => setPeriod('all')}
              className={`min-h-10 min-w-0 truncate whitespace-nowrap rounded-lg px-3 text-xs font-semibold transition-colors duration-150 motion-reduce:transition-none cursor-pointer ${
                period === 'all'
                  ? 'bg-surface text-ink shadow-xs'
                  : 'text-muted hover:text-ink'
              }`}
            >
              {isAr ? 'الكل (التاريخي)' : 'Tout'}
            </button>
            <button
              type="button"
              aria-pressed={period === 'week'}
              onClick={() => setPeriod('week')}
              className={`min-h-10 min-w-0 truncate whitespace-nowrap rounded-lg px-3 text-xs font-semibold transition-colors duration-150 motion-reduce:transition-none cursor-pointer ${
                period === 'week'
                  ? 'bg-surface text-ink shadow-xs'
                  : 'text-muted hover:text-ink'
              }`}
            >
              {isAr ? 'هذا الأسبوع' : 'Semaine en cours'}
            </button>
          </div>

          <div className="relative min-w-0 flex-1">
            <Search
              className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
              strokeWidth={1.75}
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                isAr
                  ? 'بحث بالاسم، المعرف أو الرابط…'
                  : 'Rechercher une page, @handle ou URL…'
              }
              className="min-h-11 w-full min-w-0 rounded-xl border border-line bg-canvas-soft ps-10 pe-9 text-sm text-ink placeholder:text-muted/80 focus:border-primary-bright focus:bg-surface focus:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label={isAr ? 'مسح البحث' : 'Effacer la recherche'}
                className="absolute end-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-muted hover:text-ink cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* Scoped CA filter (admin preview only) + Commune filter */}
        {(scope?.all && assignedCircs.length > 1) ||
        availableFilterCommunes.length > 1 ? (
          <div className="mt-3 min-w-0 space-y-2.5">
            {((scope?.all && assignedCircs.length > 1) ||
              availableFilterCommunes.length > 6) && (
              <div
                className={`grid min-w-0 gap-2 ${
                  scope?.all &&
                  assignedCircs.length > 1 &&
                  availableFilterCommunes.length > 6
                    ? 'grid-cols-1 sm:grid-cols-2'
                    : 'grid-cols-1 sm:max-w-xs'
                }`}
              >
                {scope?.all && assignedCircs.length > 1 && (
                  <div className="flex min-w-0 items-center gap-2">
                    <label
                      htmlFor="scooter-pages-ca-filter"
                      className="w-16 shrink-0 text-xs font-semibold text-muted sm:w-auto"
                    >
                      {isAr ? 'الدائرة :' : 'CA :'}
                    </label>
                    <select
                      id="scooter-pages-ca-filter"
                      value={selectedCirc}
                      onChange={(e) =>
                        setSelectedCirc(
                          e.target.value as 'all' | CirconscriptionId
                        )
                      }
                      className="min-h-10 min-w-0 flex-1 rounded-xl border border-line bg-canvas-soft px-3 text-xs font-semibold text-ink focus:border-primary-bright focus:bg-surface focus:outline-none"
                    >
                      <option value="all">
                        {isAr ? 'كل الدوائر' : 'Toutes les CA'}
                      </option>
                      {assignedCircs.map((c) => (
                        <option key={c.id} value={c.id}>
                          {isAr ? c.labelAr : c.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {availableFilterCommunes.length > 6 && (
                  <div className="flex min-w-0 items-center gap-2">
                    <label
                      htmlFor="scooter-pages-commune-filter"
                      className="w-16 shrink-0 text-xs font-semibold text-muted sm:w-auto"
                    >
                      {isAr ? 'البلدية :' : 'Commune :'}
                    </label>
                    <select
                      id="scooter-pages-commune-filter"
                      value={selectedCommune}
                      onChange={(e) => setSelectedCommune(e.target.value)}
                      className="min-h-10 min-w-0 flex-1 rounded-xl border border-line bg-canvas-soft px-3 text-xs font-semibold text-ink focus:border-primary-bright focus:bg-surface focus:outline-none"
                    >
                      <option value="all">
                        {isAr ? 'كل البلديات' : 'Toutes les communes'}
                      </option>
                      {availableFilterCommunes.map((com) => (
                        <option key={com} value={com}>
                          {com}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}

            {availableFilterCommunes.length > 1 &&
              availableFilterCommunes.length <= 6 && (
                <div
                  className="flex w-full min-w-0 max-w-full flex-wrap items-center gap-1.5"
                  role="tablist"
                  aria-label={
                    isAr ? 'تصفية حسب البلدية' : 'Filtrer par commune'
                  }
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={selectedCommune === 'all'}
                    onClick={() => setSelectedCommune('all')}
                    className={`min-h-9 shrink-0 whitespace-nowrap rounded-lg px-3 text-xs font-semibold transition-colors duration-150 cursor-pointer ${
                      selectedCommune === 'all'
                        ? 'bg-primary/12 text-primary'
                        : 'bg-canvas-soft text-muted hover:text-ink'
                    }`}
                  >
                    {isAr ? 'كل بلدياتي' : 'Toutes'}
                  </button>
                  {availableFilterCommunes.map((com) => (
                    <button
                      key={com}
                      type="button"
                      role="tab"
                      aria-selected={selectedCommune === com}
                      onClick={() => setSelectedCommune(com)}
                      className={`min-h-9 shrink-0 whitespace-nowrap rounded-lg px-3 text-xs font-semibold transition-colors duration-150 cursor-pointer ${
                        selectedCommune === com
                          ? 'bg-primary/12 text-primary'
                          : 'bg-canvas-soft text-muted hover:text-ink'
                      }`}
                    >
                      {com}
                    </button>
                  ))}
                </div>
              )}
          </div>
        ) : null}
      </div>

      {/* Offline note */}
      {!online && (
        <div className="flex items-center gap-2 rounded-xl border border-amber/35 bg-amber/10 px-3.5 py-2.5 text-xs font-medium text-amber">
          <WifiOff className="h-4 w-4 shrink-0" />
          <span>
            {isAr
              ? 'وضع بدون اتصال: يتم عرض الصفحات المحفوظة محلياً مع إعادة حساب الترتيب.'
              : 'Hors ligne : affichage des pages en cache avec classement recalculé localement.'}
          </span>
        </div>
      )}

      {/* Ranked list */}
      {rankedPages.length === 0 ? (
        <div className="rounded-2xl border border-line bg-surface px-5 py-10 text-center">
          <Share2
            className="mx-auto mb-3 h-8 w-8 text-muted/70"
            strokeWidth={1.6}
          />
          <p className="text-sm font-bold text-ink">
            {!hasAssignedTerritory
              ? isAr
                ? 'لم يتم إسناد أي بلدية لحسابك بعد'
                : 'Aucune CA ni commune affectée à votre compte'
              : search.trim() || selectedCommune !== 'all' || selectedCirc !== 'all'
                ? isAr
                  ? 'لا توجد صفحة مطابقة لبحثك'
                  : 'Aucune page ne correspond à ce filtre'
                : isAr
                  ? 'لا توجد صفحات مسجلة في قطاعك حالياً'
                  : 'Aucune page réseau social enregistrée dans votre secteur'}
          </p>
          <p className="mx-auto mt-1.5 max-w-md text-xs text-muted leading-relaxed">
            {!hasAssignedTerritory
              ? isAr
                ? 'تواصل مع المسؤول لإسناد الدائرة الإدارية وبلدياتك.'
                : 'Contactez l’administrateur afin qu’il vous affecte une circonscription et ses communes.'
              : search.trim() || selectedCommune !== 'all' || selectedCirc !== 'all'
                ? isAr
                  ? 'جرّب مسح البحث أو اختيار بلدية أخرى من قطاعك.'
                  : 'Essayez de réinitialiser les filtres pour revoir toutes les pages de votre secteur.'
                : isAr
                  ? 'يمكنك إضافة أي صفحة محلية مفقودة في بلدياتك مباشرة من هنا.'
                  : 'Seules les pages rattachées à vos communes affectées sont affichées. Vous pouvez ajouter une page manquante directement.'}
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
            {(search.trim() ||
              selectedCommune !== 'all' ||
              selectedCirc !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setSelectedCirc('all');
                  setSelectedCommune('all');
                }}
                className="inline-flex min-h-11 items-center justify-center rounded-xl border border-line bg-canvas-soft px-4 text-xs font-semibold text-ink hover:bg-canvas cursor-pointer"
              >
                {isAr ? 'إعادة ضبط الفلتر' : 'Réinitialiser les filtres'}
              </button>
            )}
            {canAddPage && hasAssignedTerritory && (
              <button
                type="button"
                onClick={openAddSheet}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary-solid px-4 text-xs font-bold text-white hover:brightness-110 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>{isAr ? 'إضافة صفحة' : 'Ajouter une page'}</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="grid w-full min-w-0 max-w-full grid-cols-1 gap-3 md:grid-cols-2">
          {rankedPages.map(({ page, stats }, index) => {
            const rank = index + 1;
            const circMeta = page.circonscription
              ? circMap.get(page.circonscription)
              : undefined;
            const safeUrl = isSafeExternalUrl(page.pageUrl);
            const isCopied = copiedId === page.id;
            const actionCount =
              (safeUrl ? 2 : 0) + (canCreateAnomaly ? 1 : 0);
            const actionGridClass =
              actionCount === 3
                ? 'grid-cols-3'
                : actionCount === 2
                  ? 'grid-cols-2'
                  : 'grid-cols-1';

            return (
              <article
                key={page.id}
                className="flex w-full min-w-0 max-w-full flex-col justify-between gap-3 overflow-hidden rounded-2xl border border-line bg-surface p-3.5 transition-colors duration-150 sm:p-4"
              >
                <div className="min-w-0 space-y-2.5">
                  {/* Top line: Rank + Name (bidi safe) + Always-visible Tabular Count */}
                  <div className="flex w-full min-w-0 items-start justify-between gap-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="flex min-w-0 items-start gap-1.5">
                        <span
                          className={`font-mono-tabular mt-0.5 shrink-0 text-xs font-bold ${
                            rank === 1 && stats.reported > 0
                              ? 'text-primary'
                              : 'text-muted'
                          }`}
                        >
                          #{rank}
                        </span>
                        <h3
                          dir="auto"
                          className={`min-w-0 flex-1 font-display font-bold leading-snug text-ink line-clamp-2 break-words ${
                            xlMode ? 'text-base' : 'text-[14.5px] sm:text-[15px]'
                          }`}
                          title={page.name}
                        >
                          {page.name}
                        </h3>
                      </div>

                      {/* Quiet unboxed metadata line */}
                      <p className="mt-1 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted">
                        <span className="font-medium text-ink/80">
                          {getSocialPlatformLabel(page.platform)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="break-words">{page.commune}</span>
                        {circMeta && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="break-words">
                              {isAr ? circMeta.labelAr : circMeta.label}
                            </span>
                          </>
                        )}
                        {page.handle && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span
                              dir="ltr"
                              className="max-w-full truncate font-mono text-[11px]"
                            >
                              {page.handle}
                            </span>
                          </>
                        )}
                      </p>
                    </div>

                    {/* Dominant numeric anchor (always visible on the right/end) */}
                    <div className="shrink-0 min-w-[3.6rem] rounded-xl bg-canvas-soft px-2.5 py-1.5 text-center">
                      <div
                        className={`font-mono-tabular text-lg font-bold leading-none ${
                          stats.reported > 0 ? 'text-ink' : 'text-muted'
                        }`}
                      >
                        {stats.reported}
                      </div>
                      <div className="mt-0.5 text-[10px] font-semibold leading-tight text-muted">
                        {isAr ? 'تبليغ' : 'signal.'}
                      </div>
                    </div>
                  </div>

                  {/* Breakdown line (only when > 0 reports) */}
                  {stats.reported > 0 && (
                    <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted">
                      <span>
                        <span className="font-mono-tabular font-semibold text-emerald">
                          {stats.treated}
                        </span>{' '}
                        {isAr
                          ? 'معالج'
                          : stats.treated > 1
                            ? 'traités'
                            : 'traité'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        <span
                          className={`font-mono-tabular font-semibold ${
                            stats.untreated > 0 ? 'text-ruby' : 'text-muted'
                          }`}
                        >
                          {stats.untreated}
                        </span>{' '}
                        {isAr ? 'قيد المعالجة' : 'en cours'}
                      </span>
                      {period === 'week' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>
                            {isAr ? 'الإجمالي' : 'Total'} :{' '}
                            <span className="font-mono-tabular font-semibold text-ink">
                              {page.reportedCount ?? stats.reported}
                            </span>
                          </span>
                        </>
                      )}
                    </p>
                  )}

                  {/* Visible monospace URL — strictly contained with ellipsis */}
                  <div className="flex w-full min-w-0 max-w-full items-center gap-2 overflow-hidden rounded-xl bg-canvas-soft px-2.5 py-2 sm:px-3">
                    <Globe
                      className="h-3.5 w-3.5 shrink-0 text-muted"
                      strokeWidth={1.75}
                    />
                    <span
                      dir="ltr"
                      className="min-w-0 flex-1 truncate font-mono text-[11px] text-ink/85 sm:text-[11.5px]"
                      title={page.pageUrl}
                    >
                      {formatDisplayUrl(page.pageUrl)}
                    </span>
                  </div>
                </div>

                {/* Touch-friendly balanced actions — always fit inside card */}
                {actionCount > 0 && (
                  <div className={`grid w-full min-w-0 ${actionGridClass} gap-1.5 pt-0.5 sm:gap-2`}>
                    {safeUrl && (
                      <a
                        href={page.pageUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-11 min-w-0 w-full items-center justify-center gap-1.5 rounded-xl border border-line bg-canvas-soft px-2 text-xs font-semibold text-ink transition-colors duration-150 hover:bg-canvas"
                      >
                        <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">
                          {isAr ? 'فتح' : 'Ouvrir'}
                        </span>
                      </a>
                    )}

                    {safeUrl && (
                      <button
                        type="button"
                        onClick={() => void handleCopyUrl(page)}
                        className={`inline-flex min-h-11 min-w-0 w-full items-center justify-center gap-1.5 rounded-xl border px-2 text-xs font-semibold transition-colors duration-150 cursor-pointer ${
                          isCopied
                            ? 'border-emerald/40 bg-emerald/10 text-emerald'
                            : 'border-line bg-canvas-soft text-ink hover:bg-canvas'
                        }`}
                      >
                        {isCopied ? (
                          <Check className="h-3.5 w-3.5 shrink-0" />
                        ) : (
                          <Copy className="h-3.5 w-3.5 shrink-0" />
                        )}
                        <span className="truncate">
                          {isCopied
                            ? isAr
                              ? 'نُسخ'
                              : 'Copié'
                            : isAr
                              ? 'نسخ'
                              : 'Copier'}
                        </span>
                      </button>
                    )}

                    {canCreateAnomaly && (
                      <button
                        type="button"
                        onClick={() => onReportFromPage(page)}
                        className="inline-flex min-h-11 min-w-0 w-full items-center justify-center gap-1.5 rounded-xl border border-primary/25 bg-primary/12 px-2 text-xs font-bold text-primary transition-colors duration-150 hover:bg-primary/18 cursor-pointer"
                      >
                        <Send className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">
                          {isAr ? 'تبليغ' : 'Signaler'}
                        </span>
                      </button>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Add Social Page Bottom Sheet */}
      {showAddSheet && (
        <div
          className="fixed inset-0 z-[1250] flex items-end justify-center bg-ink/55 backdrop-blur-sm sm:items-center sm:p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !submitting) {
              setShowAddSheet(false);
            }
          }}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="scooter-add-page-title"
            initial={reduceMotion ? false : { opacity: 0, y: 28 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-line bg-surface shadow-xl sm:rounded-2xl"
          >
            <div className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-line sm:hidden" />

            <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3.5 sm:px-5">
              <div className="min-w-0">
                <h3
                  id="scooter-add-page-title"
                  className="font-display text-base font-bold text-ink"
                >
                  {isAr ? 'إضافة صفحة شبكة اجتماعية' : 'Ajouter une page'}
                </h3>
                <p className="text-xs text-muted">
                  {isAr
                    ? 'مرتبطة تلقائياً بدائرتك وبلدياتك المسندة.'
                    : 'Rattachée strictement à votre CA et vos communes affectées.'}
                </p>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setShowAddSheet(false)}
                aria-label={isAr ? 'إغلاق' : 'Fermer'}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-canvas-soft hover:text-ink cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={(e) => void handleSubmitNewPage(e)}
              className="flex-1 space-y-3.5 overflow-y-auto px-4 py-4 sm:px-5"
            >
              {!online && (
                <div className="flex items-center gap-2 rounded-xl border border-amber/40 bg-amber/10 px-3 py-2.5 text-xs font-semibold text-amber">
                  <WifiOff className="h-4 w-4 shrink-0" />
                  <span>
                    {isAr
                      ? 'الاتصال بالإنترنت مطلوب لإضافة صفحة جديدة.'
                      : 'Connexion requise pour ajouter une page.'}
                  </span>
                </div>
              )}

              {/* URL */}
              <div className="space-y-1.5">
                <label
                  htmlFor="scooter-add-page-url"
                  className="block text-xs font-bold text-ink"
                >
                  {isAr ? 'رابط الصفحة (URL) *' : 'URL de la page *'}
                </label>
                <input
                  id="scooter-add-page-url"
                  type="text"
                  inputMode="url"
                  dir="ltr"
                  required
                  value={formUrl}
                  onChange={(e) => handleFormUrlChange(e.target.value)}
                  onBlur={() => {
                    if (formUrl.trim()) {
                      setFormUrl(ensureHttpScheme(formUrl));
                    }
                  }}
                  placeholder="https://www.facebook.com/..."
                  className="min-h-11 w-full rounded-xl border border-line bg-canvas-soft px-3 font-mono text-sm text-ink placeholder:text-muted/70 focus:border-primary-bright focus:bg-surface focus:outline-none"
                />
                {liveDuplicatePage && (
                  <p className="flex items-start gap-1.5 text-xs font-semibold text-ruby">
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>
                      {isAr
                        ? `هذه الصفحة مسجلة مسبقاً: ${liveDuplicatePage.name}`
                        : `Page déjà existante : ${liveDuplicatePage.name}${
                            liveDuplicatePage.commune
                              ? ` · ${liveDuplicatePage.commune}`
                              : ''
                          }`}
                    </span>
                  </p>
                )}
              </div>

              {/* Page Name */}
              <div className="space-y-1.5">
                <label
                  htmlFor="scooter-add-page-name"
                  className="block text-xs font-bold text-ink"
                >
                  {isAr ? 'اسم الصفحة *' : 'Nom de la page *'}
                </label>
                <input
                  id="scooter-add-page-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  value={formName}
                  onChange={(e) => {
                    setFormName(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder={
                    isAr ? 'مثال: أخبار بلدية الدرارية' : 'Ex. Infos Commune Draria'
                  }
                  className="min-h-11 w-full rounded-xl border border-line bg-canvas-soft px-3 text-sm text-ink placeholder:text-muted/70 focus:border-primary-bright focus:bg-surface focus:outline-none"
                />
              </div>

              {/* Platform */}
              <div className="space-y-1.5">
                <label
                  htmlFor="scooter-add-page-platform"
                  className="block text-xs font-bold text-ink"
                >
                  {isAr ? 'المنصة' : 'Plateforme'}
                </label>
                <select
                  id="scooter-add-page-platform"
                  value={formPlatform}
                  onChange={(e) => {
                    setPlatformTouched(true);
                    setFormPlatform(e.target.value as SocialPlatform);
                  }}
                  className="min-h-11 w-full rounded-xl border border-line bg-canvas-soft px-3 text-sm text-ink focus:border-primary-bright focus:bg-surface focus:outline-none"
                >
                  {SOCIAL_PLATFORMS.map((plat) => (
                    <option key={plat.id} value={plat.id}>
                      {plat.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Scoped CA & Commune */}
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label
                    htmlFor="scooter-add-page-ca"
                    className="block text-xs font-bold text-ink"
                  >
                    {isAr
                      ? 'الدائرة الإدارية (CA) *'
                      : 'Circonscription (CA) *'}
                  </label>
                  {formCircOptions.length <= 1 ? (
                    <div
                      id="scooter-add-page-ca"
                      className="flex min-h-11 items-center rounded-xl border border-line bg-canvas px-3 text-sm font-medium text-muted"
                    >
                      {formCircOptions[0]
                        ? isAr
                          ? formCircOptions[0].labelAr
                          : formCircOptions[0].label
                        : '—'}
                    </div>
                  ) : (
                    <select
                      id="scooter-add-page-ca"
                      value={formCirc}
                      onChange={(e) =>
                        handleFormCircChange(
                          e.target.value as CirconscriptionId
                        )
                      }
                      className="min-h-11 w-full rounded-xl border border-line bg-canvas-soft px-3 text-sm text-ink focus:border-primary-bright focus:bg-surface focus:outline-none"
                    >
                      {formCircOptions.map((c) => (
                        <option key={c.id} value={c.id}>
                          {isAr ? c.labelAr : c.label}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="scooter-add-page-commune"
                    className="block text-xs font-bold text-ink"
                  >
                    {isAr ? 'البلدية *' : 'Commune *'}
                  </label>
                  {formCommuneOptions.length <= 1 ? (
                    <div
                      id="scooter-add-page-commune"
                      className="flex min-h-11 items-center rounded-xl border border-line bg-canvas px-3 text-sm font-medium text-muted"
                    >
                      {formCommuneOptions[0] || '—'}
                    </div>
                  ) : (
                    <select
                      id="scooter-add-page-commune"
                      value={formCommune}
                      onChange={(e) => setFormCommune(e.target.value)}
                      className="min-h-11 w-full rounded-xl border border-line bg-canvas-soft px-3 text-sm text-ink focus:border-primary-bright focus:bg-surface focus:outline-none"
                    >
                      {formCommuneOptions.map((com) => (
                        <option key={com} value={com}>
                          {com}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>

              {/* Optional Handle & Focus */}
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label
                    htmlFor="scooter-add-page-handle"
                    className="block text-xs font-bold text-ink"
                  >
                    {isAr ? 'المعرف (اختياري)' : 'Identifiant (optionnel)'}
                  </label>
                  <input
                    id="scooter-add-page-handle"
                    type="text"
                    maxLength={80}
                    dir="ltr"
                    value={formHandle}
                    onChange={(e) => setFormHandle(e.target.value)}
                    placeholder="@nom_page"
                    className="min-h-11 w-full rounded-xl border border-line bg-canvas-soft px-3 font-mono text-sm text-ink placeholder:text-muted/70 focus:border-primary-bright focus:bg-surface focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor="scooter-add-page-focus"
                    className="block text-xs font-bold text-ink"
                  >
                    {isAr ? 'ملاحظة (اختياري)' : 'Note / focus (optionnel)'}
                  </label>
                  <input
                    id="scooter-add-page-focus"
                    type="text"
                    maxLength={200}
                    value={formFocus}
                    onChange={(e) => setFormFocus(e.target.value)}
                    placeholder={
                      isAr ? 'مجموعة محلية، صفحة أخبار…' : 'Groupe local, page citoyenne…'
                    }
                    className="min-h-11 w-full rounded-xl border border-line bg-canvas-soft px-3 text-sm text-ink placeholder:text-muted/70 focus:border-primary-bright focus:bg-surface focus:outline-none"
                  />
                </div>
              </div>

              {formError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-ruby/35 bg-ruby/10 px-3 py-2.5 text-xs font-semibold text-ruby"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="flex items-center gap-2.5 pt-2 pb-[env(safe-area-inset-bottom)]">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setShowAddSheet(false)}
                  className="min-h-12 flex-1 rounded-xl border border-line bg-canvas-soft px-4 text-xs font-semibold text-ink hover:bg-canvas cursor-pointer"
                >
                  {isAr ? 'إلغاء' : 'Annuler'}
                </button>
                <button
                  type="submit"
                  disabled={submitting || !online || Boolean(liveDuplicatePage)}
                  className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-primary-solid px-4 text-xs font-bold text-white shadow-sm hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Plus className="h-4 w-4" />
                  )}
                  <span>
                    {submitting
                      ? isAr
                        ? 'جاري الحفظ…'
                        : 'Enregistrement…'
                      : isAr
                        ? 'إضافة الصفحة'
                        : 'Enregistrer la page'}
                  </span>
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </section>
  );
};
