import React, { useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  CheckCircle2,
  Link2,
  Plus,
  Radio,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import { CIRCONSCRIPTIONS } from '../../data/anomaliesData';
import type {
  AnomalyDomainMeta,
  AnomalyGroupMeta,
  AnomalyPriority,
  AnomalyRecord,
  AnomalyTypeId,
  AnomalyTypeMeta,
  CirconscriptionId,
  EpicMeta,
  SocialPageRecord,
  SocialPlatform,
} from '../../types/anomaly';
import { api, ApiError } from '../../utils/api';
import { isSafeExternalUrl } from '../../utils/consentAndAnalytics';
import {
  formatSocialPlatformLabel,
  getInterceptInputClass,
  normalizeSocialUrlClient,
} from './stateStyles';

export interface InterceptionPrefill {
  sourcePageId?: string;
  sourcePlatform?: SocialPlatform;
  sourceUrl?: string;
  circonscription?: CirconscriptionId;
  commune?: string;
}

interface InterceptionFormViewProps {
  anomalies: AnomalyRecord[];
  socialPages: SocialPageRecord[];
  groups: AnomalyGroupMeta[];
  domains: AnomalyDomainMeta[];
  anomalyTypes: AnomalyTypeMeta[];
  epics: EpicMeta[];
  currentWeekId: string;
  prefill?: InterceptionPrefill | null;
  darkMode: boolean;
  isAr: boolean;
  inModal?: boolean;
  onClose?: () => void;
  onCreated: (anomaly: AnomalyRecord) => Promise<void> | void;
  onViewInRegistry: (anomaly: AnomalyRecord) => void;
  onClearPrefill?: () => void;
}

export const InterceptionFormView: React.FC<InterceptionFormViewProps> = ({
  anomalies,
  socialPages,
  groups,
  domains,
  anomalyTypes,
  epics,
  currentWeekId,
  prefill,
  darkMode,
  isAr,
  inModal = false,
  onClose,
  onCreated,
  onViewInRegistry,
  onClearPrefill,
}) => {
  const prefersReduced = useReducedMotion();

  const [sourceUrl, setSourceUrl] = useState('');
  const [sourcePageId, setSourcePageId] = useState('');
  const [sourcePlatform, setSourcePlatform] =
    useState<SocialPlatform>('facebook');
  const [circonscription, setCirconscription] =
    useState<CirconscriptionId>('sidi_mhamed');
  const [commune, setCommune] = useState(CIRCONSCRIPTIONS[0].communes[0]);
  const [location, setLocation] = useState('');
  const [groupeOrdre, setGroupeOrdre] = useState<string>('');
  const [domaineOrdre, setDomaineOrdre] = useState<string>('');
  const [subTypeOrdre, setSubTypeOrdre] = useState<string>('');
  const [macroType, setMacroType] = useState<AnomalyTypeId>(
    anomalyTypes[0]?.id || 'dechets_menagers'
  );
  const [epic, setEpic] = useState<string>(epics[0]?.code || 'NETCOM');
  const [priority, setPriority] = useState<AnomalyPriority>('normale');
  const [notes, setNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createdAnomaly, setCreatedAnomaly] = useState<AnomalyRecord | null>(
    null
  );

  // Apply prefill when coming from Social Pages
  useEffect(() => {
    if (!prefill) return;
    if (prefill.sourceUrl) setSourceUrl(prefill.sourceUrl);
    if (prefill.sourcePageId) setSourcePageId(prefill.sourcePageId);
    if (prefill.sourcePlatform) setSourcePlatform(prefill.sourcePlatform);
    if (prefill.circonscription) {
      setCirconscription(prefill.circonscription);
      const circ = CIRCONSCRIPTIONS.find(
        (c) => c.id === prefill.circonscription
      );
      if (prefill.commune && circ?.communes.includes(prefill.commune)) {
        setCommune(prefill.commune);
      } else if (circ) {
        setCommune(circ.communes[0]);
      }
    }
    setCreatedAnomaly(null);
    setErrorMsg(null);
    onClearPrefill?.();
  }, [prefill, onClearPrefill]);

  const circMeta = useMemo(
    () =>
      CIRCONSCRIPTIONS.find((c) => c.id === circonscription) ||
      CIRCONSCRIPTIONS[0],
    [circonscription]
  );

  const availableDomains = useMemo(() => {
    if (!groupeOrdre) return domains;
    const gNum = Number(groupeOrdre);
    return domains.filter((d) => d.groupeOrdre === gNum);
  }, [domains, groupeOrdre]);

  const selectedDomain = useMemo(() => {
    if (!domaineOrdre) return null;
    const dNum = Number(domaineOrdre);
    return domains.find((d) => d.ordre === dNum) || null;
  }, [domains, domaineOrdre]);

  const availableSubTypes = selectedDomain?.types || [];

  // Real-time duplicate URL detection against loaded Wilaya anomalies
  const liveDuplicate = useMemo(() => {
    const clean = sourceUrl.trim();
    if (!clean || !isSafeExternalUrl(clean)) return null;
    const targetNorm = normalizeSocialUrlClient(clean);
    if (!targetNorm) return null;
    return (
      anomalies.find(
        (a) =>
          a.sourceUrl && normalizeSocialUrlClient(a.sourceUrl) === targetNorm
      ) || null
    );
  }, [sourceUrl, anomalies]);

  const handleSelectPage = (nextPageId: string) => {
    setSourcePageId(nextPageId);
    const page = socialPages.find((p) => p.id === nextPageId);
    if (!page) return;
    setSourcePlatform(page.platform);
    if (page.circonscription) {
      setCirconscription(page.circonscription);
      const circ = CIRCONSCRIPTIONS.find((c) => c.id === page.circonscription);
      if (page.commune && circ?.communes.includes(page.commune)) {
        setCommune(page.commune);
      } else if (circ) {
        setCommune(circ.communes[0]);
      }
    }
  };

  const handleSelectCirc = (nextCirc: CirconscriptionId) => {
    setCirconscription(nextCirc);
    const circ = CIRCONSCRIPTIONS.find((c) => c.id === nextCirc);
    if (circ && !circ.communes.includes(commune)) {
      setCommune(circ.communes[0]);
    }
  };

  const handleSelectGroup = (nextGroup: string) => {
    setGroupeOrdre(nextGroup);
    setDomaineOrdre('');
    setSubTypeOrdre('');
  };

  const handleSelectDomain = (nextDom: string) => {
    setDomaineOrdre(nextDom);
    setSubTypeOrdre('');
    const d = domains.find((item) => String(item.ordre) === nextDom);
    if (d) {
      setMacroType(d.macroType);
      setGroupeOrdre(String(d.groupeOrdre));
      if (d.suggestedEpic) setEpic(d.suggestedEpic);
      if (d.priority) setPriority(d.priority);
    }
  };

  const resetForAnother = () => {
    setSourceUrl('');
    setLocation('');
    setNotes('');
    setSubTypeOrdre('');
    setErrorMsg(null);
    setCreatedAnomaly(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleanUrl = sourceUrl.trim();
    if (!cleanUrl || !isSafeExternalUrl(cleanUrl)) {
      setErrorMsg(
        isAr
          ? 'يرجى إدخال رابط صحيح للمنشور (http:// أو https://).'
          : 'Veuillez saisir un lien de publication valide (http:// ou https://).'
      );
      return;
    }
    if (location.trim().length < 2) {
      setErrorMsg(
        isAr
          ? 'يرجى تحديد العنوان أو المعلم الميداني.'
          : 'Veuillez renseigner une adresse ou un repère.'
      );
      return;
    }
    if (liveDuplicate) {
      setErrorMsg(
        isAr
          ? `هذا الرابط مسجل مسبقاً (${liveDuplicate.reference} · ${liveDuplicate.commune}).`
          : `Ce lien a déjà été déclaré (${liveDuplicate.reference} · ${liveDuplicate.commune}).`
      );
      return;
    }

    const subTypeObj = availableSubTypes.find(
      (s) => String(s.ordre) === subTypeOrdre
    );

    setSubmitting(true);
    try {
      const res = await api.createAnomaly({
        week: currentWeekId,
        circonscription,
        commune,
        type: macroType,
        ...(groupeOrdre ? { groupeOrdre: Number(groupeOrdre) } : {}),
        ...(selectedDomain
          ? {
              domaineOrdre: selectedDomain.ordre,
              domaineAr: selectedDomain.domaineAr,
            }
          : {}),
        ...(subTypeObj
          ? {
              subTypeOrdre: subTypeObj.ordre,
              subTypeAr: subTypeObj.labelAr,
            }
          : {}),
        priority,
        epic: epic as AnomalyRecord['epic'],
        status: 'untreated',
        location: location.trim(),
        notes: notes.trim(),
        origin: 'reseaux_sociaux',
        reportNature: 'interception',
        ...(sourcePageId ? { sourcePageId } : {}),
        sourcePlatform,
        sourceUrl: cleanUrl,
      });

      setCreatedAnomaly(res.anomaly);
      await onCreated(res.anomaly);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : isAr
            ? 'تعذّر حفظ الاعتراض. يرجى المحاولة مجدداً.'
            : "Impossible d'enregistrer l'interception."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const labelCls = darkMode
    ? 'mb-1.5 block text-[11px] font-semibold tracking-wide text-slate-200'
    : 'mb-1.5 block text-[11px] font-semibold tracking-wide text-slate-800';
  const inputCls = `w-full ${getInterceptInputClass(darkMode)}`;
  const mutedCls = darkMode ? 'text-slate-400' : 'text-slate-600';
  const dividerCls = darkMode ? 'border-white/[0.09]' : 'border-slate-200/90';

  const sectionLabelCls = darkMode
    ? 'text-[10px] font-bold uppercase tracking-widest text-[#7aa7ff]'
    : 'text-[10px] font-bold uppercase tracking-widest text-[#0b3a8f]';

  const shellCls = inModal
    ? 'flex max-h-[90dvh] w-full flex-col overflow-hidden'
    : darkMode
      ? 'mx-auto max-w-3xl overflow-hidden rounded-3xl border border-white/[0.12] bg-[#081629]/90 backdrop-blur-xl shadow-2xl'
      : 'mx-auto max-w-3xl overflow-hidden rounded-3xl border border-slate-200/90 bg-white/95 backdrop-blur-xl shadow-xl';

  if (createdAnomaly) {
    return (
      <div className={shellCls}>
        <div
          className={`flex shrink-0 items-center justify-between gap-3 border-b px-5 py-4 sm:px-6 ${dividerCls}`}
        >
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
            </div>
            <h2 className="text-base font-bold tracking-tight">
              {isAr ? 'تم تسجيل الاعتراض' : 'Interception enregistrée'}
            </h2>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label={isAr ? 'إغلاق' : 'Fermer'}
              className={`flex h-9 w-9 items-center justify-center rounded-xl transition-colors cursor-pointer ${
                darkMode
                  ? 'bg-white/[0.06] text-slate-300 hover:bg-white/15 hover:text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <motion.div
          initial={prefersReduced ? false : { opacity: 0, scale: 0.96, y: 8 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
          className="space-y-5 p-6 text-center sm:p-8"
        >
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-emerald-500/30 bg-emerald-500/15 text-emerald-400 shadow-[0_0_32px_-6px_rgba(16,185,129,0.5)]">
            <CheckCircle2 className="h-8 w-8" aria-hidden="true" />
          </div>

          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 font-mono text-xs font-bold text-emerald-400">
              #{createdAnomaly.reference}
            </div>
            <h3 className="text-lg font-bold tracking-tight">
              {createdAnomaly.commune}
            </h3>
            <p className={`mx-auto max-w-md text-xs leading-relaxed ${mutedCls}`}>
              {isAr
                ? 'تم إشعار مفتش الدراجة للبلدية لالتقاط صورة قبل وإحداثيات GPS ميدانياً وتحويل الاعتراض إلى بلاغ.'
                : 'Le scooter de la commune a été notifié. Il captera la photo AVANT et les coordonnées GPS sur le terrain.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={resetForAnother}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 px-5 text-xs font-bold text-white shadow-[0_8px_20px_-8px_rgba(245,158,11,0.65)] transition-transform hover:brightness-110 active:scale-[0.98] cursor-pointer"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{isAr ? 'اعتراض جديد' : 'Nouvelle interception'}</span>
            </button>
            <button
              type="button"
              onClick={() => onViewInRegistry(createdAnomaly)}
              className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-5 text-xs font-semibold transition-colors cursor-pointer ${
                darkMode
                  ? 'border-white/15 bg-white/[0.06] text-slate-100 hover:bg-white/[0.12]'
                  : 'border-slate-300 bg-slate-100 text-slate-900 hover:bg-slate-200'
              }`}
            >
              <span>{isAr ? 'عرض التفاصيل' : 'Voir le détail'}</span>
            </button>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className={`inline-flex min-h-11 items-center rounded-xl px-4 text-xs font-semibold transition-colors cursor-pointer ${mutedCls} hover:underline`}
              >
                {isAr ? 'إغلاق' : 'Fermer'}
              </button>
            )}
          </div>
        </motion.div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className={shellCls}>
      {/* Sticky Header */}
      <header
        className={`flex shrink-0 items-center justify-between gap-3 border-b px-5 py-4 sm:px-6 ${dividerCls} ${
          darkMode
            ? 'bg-[linear-gradient(120deg,rgba(11,58,143,0.22)_0%,rgba(245,158,11,0.08)_100%)]'
            : 'bg-[linear-gradient(120deg,rgba(11,58,143,0.06)_0%,rgba(245,158,11,0.06)_100%)]'
        }`}
      >
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-500/40 bg-amber-500/15 text-amber-400 shadow-[0_0_24px_-8px_rgba(245,158,11,0.7)]">
            <Radio className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2
              id="intercept-modal-title"
              className="truncate text-base font-bold tracking-tight"
            >
              {isAr ? 'تصريح اعتراض سريع' : 'Nouvelle interception'}
            </h2>
            <p className={`truncate text-xs ${mutedCls}`}>
              {isAr
                ? 'بدون GPS أو صورة قبل — يتم الإكمال ميدانياً'
                : 'Moins de 30s · sans GPS ni photo AVANT'}
            </p>
          </div>
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label={isAr ? 'إغلاق' : 'Fermer'}
            className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-all duration-150 active:scale-95 cursor-pointer ${
              darkMode
                ? 'bg-white/[0.06] text-slate-200 hover:bg-white/[0.14] hover:text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <X className="h-4.5 w-4.5" aria-hidden="true" />
          </button>
        )}
      </header>

      {/* Scrollable Form Body */}
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 space-y-5 sm:px-6">
        {/* Section 1: Publication Source */}
        <div className="space-y-3">
          <div className={sectionLabelCls}>
            {isAr ? '1 · مصدر المنشور' : '1 · Source de la publication'}
          </div>
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-12">
            <div className="sm:col-span-7">
              <label htmlFor="int-source-url" className={labelCls}>
                <span className="inline-flex items-center gap-1.5">
                  <Link2 className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
                  <span>{isAr ? 'رابط المنشور *' : 'Lien de la publication *'}</span>
                </span>
              </label>
              <input
                id="int-source-url"
                type="url"
                required
                autoFocus={inModal}
                dir="ltr"
                value={sourceUrl}
                onChange={(e) => {
                  setSourceUrl(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder="https://www.facebook.com/..."
                className={`${inputCls} font-mono text-xs`}
              />
              {liveDuplicate && (
                <div
                  className={`mt-2 flex items-start gap-2 rounded-xl border px-3 py-2 text-xs ${
                    darkMode
                      ? 'border-rose-500/45 bg-rose-500/12 text-rose-200'
                      : 'border-rose-300 bg-rose-50 text-rose-800'
                  }`}
                >
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {isAr
                      ? `رابط مكرر: مسجل مسبقاً (${liveDuplicate.reference} · ${liveDuplicate.commune})`
                      : `Doublon détecté : déjà déclaré (${liveDuplicate.reference} · ${liveDuplicate.commune}).`}
                  </span>
                </div>
              )}
            </div>

            <div className="sm:col-span-5">
              <label htmlFor="int-source-page" className={labelCls}>
                {isAr ? 'الصفحة المصدر (اختياري)' : 'Page source (optionnel)'}
              </label>
              <select
                id="int-source-page"
                value={sourcePageId}
                onChange={(e) => handleSelectPage(e.target.value)}
                className={inputCls}
              >
                <option value="">
                  {isAr ? '— غير محددة —' : '— Aucune page —'}
                </option>
                {socialPages.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({formatSocialPlatformLabel(p.platform)})
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Section 2: Territory & Location */}
        <div className={`space-y-3 border-t pt-4 ${dividerCls}`}>
          <div className={sectionLabelCls}>
            {isAr ? '2 · التموقع الجغرافي' : '2 · Territoire & repère'}
          </div>
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-12">
            <div className="sm:col-span-4">
              <label htmlFor="int-ca" className={labelCls}>
                {isAr ? 'المقاطعة (CA) *' : 'Circonscription (CA) *'}
              </label>
              <select
                id="int-ca"
                value={circonscription}
                onChange={(e) =>
                  handleSelectCirc(e.target.value as CirconscriptionId)
                }
                className={inputCls}
              >
                {CIRCONSCRIPTIONS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {isAr ? c.labelAr : c.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-4">
              <label htmlFor="int-commune" className={labelCls}>
                {isAr ? 'البلدية *' : 'Commune *'}
              </label>
              <select
                id="int-commune"
                value={commune}
                onChange={(e) => setCommune(e.target.value)}
                className={inputCls}
              >
                {circMeta.communeDetails.map((com) => (
                  <option key={com.nameFr} value={com.nameFr}>
                    {isAr ? com.nameAr : com.nameFr}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-4">
              <label htmlFor="int-platform" className={labelCls}>
                {isAr ? 'المنصة' : 'Plateforme'}
              </label>
              <select
                id="int-platform"
                value={sourcePlatform}
                onChange={(e) =>
                  setSourcePlatform(e.target.value as SocialPlatform)
                }
                className={inputCls}
              >
                <option value="facebook">Facebook</option>
                <option value="instagram">Instagram</option>
                <option value="tiktok">TikTok</option>
                <option value="x">X (Twitter)</option>
                <option value="autre">{isAr ? 'أخرى' : 'Autre'}</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="int-location" className={labelCls}>
              {isAr ? 'العنوان أو المعلم الميداني *' : 'Adresse ou repère *'}
            </label>
            <input
              id="int-location"
              type="text"
              required
              minLength={2}
              maxLength={240}
              value={location}
              onChange={(e) => {
                setLocation(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder={
                isAr
                  ? 'مثال: قرب ساحة أول ماي، أمام المدرسة...'
                  : 'Ex. Place Audin, face à la station de métro...'
              }
              className={inputCls}
            />
          </div>
        </div>

        {/* Section 3: Qualification & Routing */}
        <div className={`space-y-3 border-t pt-4 ${dividerCls}`}>
          <div className={sectionLabelCls}>
            {isAr ? '3 · التصنيف والتوجيه' : '3 · Classification & routage'}
          </div>
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
            <div>
              <label htmlFor="int-group" className={labelCls}>
                {isAr ? 'المجموعة' : 'Groupe'}
              </label>
              <select
                id="int-group"
                value={groupeOrdre}
                onChange={(e) => handleSelectGroup(e.target.value)}
                className={inputCls}
              >
                <option value="">{isAr ? '— اختيار —' : '— Choisir —'}</option>
                {groups.map((g) => (
                  <option key={g.ordre} value={g.ordre}>
                    {isAr ? g.labelAr : g.labelFr}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="int-domain" className={labelCls}>
                {isAr ? 'المجال' : 'Domaine'}
              </label>
              <select
                id="int-domain"
                value={domaineOrdre}
                onChange={(e) => handleSelectDomain(e.target.value)}
                className={inputCls}
              >
                <option value="">{isAr ? '— اختيار —' : '— Choisir —'}</option>
                {availableDomains.map((d) => (
                  <option key={d.ordre} value={d.ordre}>
                    {isAr ? d.domaineAr : d.labelFr || d.domaineAr}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="int-subtype" className={labelCls}>
                {isAr ? 'النوع الدقيق' : 'Type'}
              </label>
              <select
                id="int-subtype"
                value={subTypeOrdre}
                onChange={(e) => setSubTypeOrdre(e.target.value)}
                disabled={availableSubTypes.length === 0}
                className={`${inputCls} disabled:opacity-45`}
              >
                <option value="">{isAr ? '— اختياري —' : '— Optionnel —'}</option>
                {availableSubTypes.map((st) => (
                  <option key={st.ordre} value={st.ordre}>
                    {isAr ? st.labelAr : st.labelFr || st.labelAr}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label htmlFor="int-epic" className={labelCls}>
                {isAr ? 'المؤسسة المقترحة (EPIC) *' : 'EPIC suggéré *'}
              </label>
              <select
                id="int-epic"
                value={epic}
                onChange={(e) => setEpic(e.target.value)}
                className={`${inputCls} font-mono text-xs`}
              >
                {epics.map((ep) => (
                  <option key={ep.code} value={ep.code}>
                    {ep.displayCode || ep.code} — {ep.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <span className={labelCls}>{isAr ? 'الأولوية *' : 'Priorité *'}</span>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'normale', fr: 'Normale', ar: 'عادية' },
                    { id: 'haute', fr: 'Haute', ar: 'عالية' },
                    { id: 'critique', fr: 'Critique', ar: 'حرجة' },
                  ] as const
                ).map((opt) => {
                  const active = priority === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPriority(opt.id)}
                      className={`min-h-10 rounded-xl border px-2 text-xs font-semibold cursor-pointer transition-all duration-150 active:scale-[0.97] motion-reduce:transition-none ${
                        active
                          ? opt.id === 'critique'
                            ? darkMode
                              ? 'border-rose-400/70 bg-rose-500/20 text-rose-200 shadow-[0_0_16px_-6px_rgba(244,63,94,0.7)]'
                              : 'border-rose-600 bg-rose-50 text-rose-900'
                            : opt.id === 'haute'
                              ? darkMode
                                ? 'border-amber-400/70 bg-amber-500/20 text-amber-200 shadow-[0_0_16px_-6px_rgba(245,158,11,0.7)]'
                                : 'border-amber-600 bg-amber-50 text-amber-900'
                              : darkMode
                                ? 'border-[#7aa7ff]/70 bg-[#0b3a8f]/35 text-[#a8c8ff] shadow-[0_0_16px_-6px_rgba(122,167,255,0.65)]'
                                : 'border-[#0b3a8f] bg-[#0b3a8f]/10 text-[#0b3a8f]'
                          : darkMode
                            ? 'border-white/[0.12] bg-[#050f1e]/75 text-slate-300 hover:border-white/25 hover:text-white'
                            : 'border-slate-300/80 bg-white text-slate-600 hover:text-slate-950'
                      }`}
                    >
                      {isAr ? opt.ar : opt.fr}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="int-notes" className={labelCls}>
              {isAr ? 'ملاحظة (اختياري)' : 'Note (optionnel)'}
            </label>
            <textarea
              id="int-notes"
              rows={2}
              maxLength={1000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                isAr
                  ? 'ملخص مختصر للمنشور أو تفاصيل إضافية...'
                  : 'Contexte bref issu de la publication...'
              }
              className={inputCls}
            />
          </div>
        </div>

        {/* Notice */}
        <div
          className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-[11px] ${
            darkMode
              ? 'border-[#7aa7ff]/20 bg-[#0b3a8f]/15 text-[#b5d0ff]'
              : 'border-[#0b3a8f]/20 bg-[#0b3a8f]/[0.06] text-[#0b3a8f]'
          }`}
        >
          <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            {isAr
              ? 'تُنشأ كـ « اعتراض » بدون GPS ولا صورة قبل. يتكفل المفتش الميداني بالتأهيل.'
              : 'Créée en « interception » sans GPS ni photo AVANT. Le scooter complète sur le terrain.'}
          </span>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
              darkMode
                ? 'border-rose-500/45 bg-rose-500/12 text-rose-200'
                : 'border-rose-300 bg-rose-50 text-rose-800'
            }`}
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        )}
      </div>

      {/* Sticky Footer */}
      <footer
        className={`flex shrink-0 flex-wrap items-center justify-end gap-2.5 border-t px-5 py-3.5 sm:px-6 ${dividerCls} ${
          darkMode ? 'bg-[#061224]/90' : 'bg-slate-50/90'
        }`}
      >
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className={`min-h-10 rounded-xl border px-4 text-xs font-semibold transition-colors cursor-pointer ${
              darkMode
                ? 'border-white/15 bg-white/[0.04] text-slate-200 hover:bg-white/[0.1]'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            {isAr ? 'إلغاء' : 'Annuler'}
          </button>
        )}
        <button
          type="submit"
          disabled={submitting || Boolean(liveDuplicate)}
          className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 px-5 text-xs font-bold text-white shadow-[0_8px_22px_-8px_rgba(245,158,11,0.7)] transition-all duration-150 hover:brightness-110 active:scale-[0.98] disabled:opacity-45 cursor-pointer"
        >
          <Send className="h-3.5 w-3.5" aria-hidden="true" />
          <span>
            {submitting
              ? isAr
                ? 'جارٍ التسجيل...'
                : 'Enregistrement...'
              : isAr
                ? 'إرسال الاعتراض'
                : "Enregistrer l'interception"}
          </span>
        </button>
      </footer>
    </form>
  );
};
