import React, { useEffect, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Clock,
  ExternalLink,
  Satellite,
  X,
} from 'lucide-react';
import {
  ANOMALY_TYPES,
  CIRCONSCRIPTIONS,
  formatFrDecimal,
  getEpicDisplayCode,
} from '../data/anomaliesData';
import {
  AnomalyRecord,
  AnomalyStatus,
  FilterDimension,
  SocialPageRecord,
} from '../types/anomaly';
import { useI18n } from '../i18n';
import {
  formatTreatmentDateTime,
  formatTreatmentRole,
} from '../utils/treatmentFormat';
import { resolveRecordDomainMeta } from '../utils/aggregateReport';
import { isSafeExternalUrl } from '../utils/consentAndAnalytics';

interface DrilldownDrawerProps {
  filter: FilterDimension | null;
  anomalies: AnomalyRecord[];
  socialPages?: SocialPageRecord[];
  overrideItems?: AnomalyRecord[] | null;
  overrideSubtitle?: string;
  readOnly?: boolean;
  darkMode?: boolean;
  isAr?: boolean;
  onClose: () => void;
  onToggleStatus: (id: string) => void;
  onOpenInRegistry: (filter: FilterDimension) => void;
  onLocateOnSatellite?: (id: string) => void;
  onOpenEvidence?: (record: AnomalyRecord) => void;
}

export const DrilldownDrawer: React.FC<DrilldownDrawerProps> = ({
  filter,
  anomalies,
  socialPages = [],
  overrideItems = null,
  overrideSubtitle,
  readOnly = false,
  darkMode = false,
  isAr = false,
  onClose,
  onToggleStatus,
  onOpenInRegistry,
  onLocateOnSatellite,
  onOpenEvidence,
}) => {
  const { lang, t } = useI18n();
  const [statusTab, setStatusTab] = useState<'all' | AnomalyStatus>('all');

  useEffect(() => {
    setStatusTab('all');
  }, [filter]);

  useEffect(() => {
    if (!filter) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [filter, onClose]);

  if (!filter) return null;

  const circMap = new Map(CIRCONSCRIPTIONS.map((c) => [c.id, c.label]));
  const typeMap = new Map(ANOMALY_TYPES.map((t) => [t.id, t]));
  const pageMap = new Map(socialPages.map((p) => [p.id, p]));

  const matching = overrideItems
    ? overrideItems
    : anomalies.filter((item) => {
        if (filter.kind === 'circonscription') return item.circonscription === filter.value;
        if (filter.kind === 'commune') return item.commune === filter.value;
        if (filter.kind === 'type') return item.type === filter.value;
        if (filter.kind === 'domain') return resolveRecordDomainMeta(item).ordre === filter.value;
        if (filter.kind === 'group') return resolveRecordDomainMeta(item).groupeOrdre === filter.value;
        if (filter.kind === 'subtype') {
          const dom = resolveRecordDomainMeta(item);
          return `${dom.ordre}::${dom.subTypeAr}` === filter.value;
        }
        if (filter.kind === 'epic') return item.epic === filter.value;
        return item.status === filter.value;
      });

  const treatedCount = matching.filter((m) => m.status === 'treated').length;
  const inProgressCount = matching.filter(
    (m) => m.status === 'in_progress'
  ).length;
  const strictUntreatedCount = matching.filter(
    (m) => m.status === 'untreated'
  ).length;
  const rate = matching.length > 0 ? (treatedCount / matching.length) * 100 : 0;

  const displayed =
    statusTab === 'all'
      ? matching
      : matching.filter((m) => m.status === statusTab);

  return (
    <div
      className="no-print fixed inset-0 z-50 flex justify-end bg-slate-950/60 backdrop-blur-[1px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${isAr ? 'التفاصيل' : 'Détail'} : ${filter.title}`}
    >
      <aside
        className={`w-full max-w-[480px] h-full border-s shadow-xl flex flex-col ${
          darkMode
            ? 'bg-[#0f2036] border-slate-800 text-slate-100'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className={`px-6 py-4 border-b flex items-start justify-between gap-4 ${
            darkMode ? 'border-slate-800' : 'border-slate-200'
          }`}
        >
          <div className="min-w-0">
            <div className={`text-xs font-medium mb-0.5 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
              {overrideSubtitle ||
                (isAr
                  ? 'تفاصيل تحليلية'
                  : 'Détail analytique · Synthèse hebdomadaire')}
            </div>
            <h3 className={`font-display text-lg font-bold truncate ${darkMode ? 'text-white' : 'text-slate-900'}`}>
              {filter.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isAr ? 'إغلاق اللوحة' : 'Fermer le panneau'}
            className={`p-2 rounded-lg transition-colors cursor-pointer ${
              darkMode
                ? 'text-slate-400 hover:text-white hover:bg-slate-800'
                : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Summary strip */}
        <div
          className={`px-6 py-3 border-b grid grid-cols-3 gap-4 ${
            darkMode
              ? 'bg-[#07111f] border-slate-800'
              : 'bg-slate-50 border-slate-200'
          }`}
        >
          <div>
            <div className={`text-xs ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
              {isAr ? 'المسجلة' : 'Signalées'}
            </div>
            <div className={`font-mono text-xl font-bold tabular-nums ${darkMode ? 'text-white' : 'text-slate-900'}`}>
              {matching.length}
            </div>
          </div>
          <div>
            <div className={`text-xs ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
              {isAr ? 'المعالجة' : 'Traitées'}
            </div>
            <div className="font-mono text-xl font-bold tabular-nums text-emerald-500">
              {treatedCount}
            </div>
          </div>
          <div>
            <div className={`text-xs ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
              {isAr ? 'النسبة' : 'Taux'}
            </div>
            <div className="font-mono text-xl font-bold tabular-nums text-sky-500">
              {formatFrDecimal(rate)}%
            </div>
          </div>
        </div>

        {/* Filter bar */}
        {!overrideItems && filter.kind !== 'status' && (
          <div
            className={`px-6 py-3 border-b flex items-center justify-between gap-2 overflow-x-auto ${
              darkMode ? 'border-slate-800' : 'border-slate-200'
            }`}
          >
            <div
              className={`inline-flex items-center gap-1 p-1 rounded-lg ${
                darkMode ? 'bg-[#07111f]' : 'bg-slate-100'
              }`}
            >
              <button
                type="button"
                onClick={() => setStatusTab('all')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  statusTab === 'all'
                    ? darkMode
                      ? 'bg-slate-800 text-white'
                      : 'bg-white text-slate-900 shadow-sm'
                    : darkMode
                      ? 'text-slate-400 hover:text-white'
                      : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {isAr ? 'الكل' : 'Toutes'} ({matching.length})
              </button>
              <button
                type="button"
                onClick={() => setStatusTab('untreated')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  statusTab === 'untreated'
                    ? darkMode
                      ? 'bg-slate-800 text-rose-300'
                      : 'bg-white text-[#be123c] shadow-sm'
                    : darkMode
                      ? 'text-slate-400 hover:text-white'
                      : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {isAr ? 'غير معالج' : 'Non traité'} ({strictUntreatedCount})
              </button>
              <button
                type="button"
                onClick={() => setStatusTab('in_progress')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  statusTab === 'in_progress'
                    ? darkMode
                      ? 'bg-slate-800 text-blue-300'
                      : 'bg-white text-amber-800 shadow-sm'
                    : darkMode
                      ? 'text-slate-400 hover:text-white'
                      : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {isAr ? 'قيد المعالجة' : 'En cours'} ({inProgressCount})
              </button>
              <button
                type="button"
                onClick={() => setStatusTab('treated')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  statusTab === 'treated'
                    ? darkMode
                      ? 'bg-slate-800 text-emerald-300'
                      : 'bg-white text-[#0f766e] shadow-sm'
                    : darkMode
                      ? 'text-slate-400 hover:text-white'
                      : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {isAr ? 'معالج' : 'Traité'} ({treatedCount})
              </button>
            </div>
          </div>
        )}

        {/* List */}
        <div
          className={`flex-1 overflow-y-auto divide-y ${
            darkMode ? 'divide-slate-800' : 'divide-slate-100'
          }`}
        >
          {displayed.length === 0 ? (
            <div className={`p-8 text-center text-sm ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
              {isAr
                ? 'لا توجد بلاغات في هذه الفئة.'
                : 'Aucune anomalie dans cette catégorie.'}
            </div>
          ) : (
            displayed.map((item) => {
              const tMeta = typeMap.get(item.type);
              const isTreated = item.status === 'treated';
              const sourcePage = item.sourcePageId
                ? pageMap.get(item.sourcePageId)
                : undefined;
              const hasPhotos = Boolean(item.photoBefore || item.photoAfter);
              return (
                <div
                  key={item.id}
                  className={`px-6 py-3.5 transition-colors flex items-start justify-between gap-3 ${
                    darkMode ? 'hover:bg-slate-800/40' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="min-w-0 space-y-1">
                    <div className={`flex items-center gap-2 text-xs ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                      <span className={`font-mono-tabular font-semibold ${darkMode ? 'text-slate-100' : 'text-slate-900'}`}>
                        {item.reference}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span
                        dir={item.epic === 'COMMUNES' ? 'rtl' : undefined}
                        className={`${
                          item.epic === 'COMMUNES' ? 'font-arabic' : 'font-mono-tabular'
                        } font-semibold text-sky-500`}
                      >
                        {getEpicDisplayCode(item.epic)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">
                        {circMap.get(item.circonscription)}
                      </span>
                    </div>
                    <div className={`text-sm font-medium ${darkMode ? 'text-slate-100' : 'text-slate-900'}`}>
                      {item.location}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                      <span dir="rtl" className="font-arabic font-semibold text-slate-800">
                        {item.domaineAr
                          ? `${item.domaineAr}${item.subTypeAr ? ` · ${item.subTypeAr}` : ''}`
                          : tMeta?.labelAr}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{item.reportedAt}</span>
                      {sourcePage && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#1d4ed8] font-medium truncate max-w-[160px]">
                            {sourcePage.name}
                          </span>
                        </>
                      )}
                    </div>
                    {isTreated && item.treatedByName && (
                      <div className="text-[11px] font-medium text-emerald-700">
                        {t('treatedBy')} : {item.treatedByName} ·{' '}
                        {formatTreatmentRole(item.treatedByRole, t)} ·{' '}
                        {formatTreatmentDateTime(
                          item.updatedAt,
                          lang === 'ar' ? 'ar-DZ' : 'fr-FR'
                        )}
                      </div>
                    )}
                  </div>

                  <div className="shrink-0 flex items-center gap-1.5">
                    {item.sourceUrl && isSafeExternalUrl(item.sourceUrl) && (
                      <a
                        href={item.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Ouvrir le lien du signalement"
                        aria-label="Ouvrir le lien du signalement"
                        className="p-1.5 rounded-md border border-slate-200 text-[#1d4ed8] hover:border-blue-200 hover:bg-blue-50 transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                    {onOpenEvidence && (
                      <button
                        type="button"
                        onClick={() => onOpenEvidence(item)}
                        title="Photos Avant / Après et source"
                        aria-label="Photos Avant / Après et source"
                        className={`p-1.5 rounded-md border transition-colors cursor-pointer ${
                          hasPhotos
                            ? 'border-teal-200 bg-teal-50 text-[#0f766e]'
                            : 'border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-100'
                        }`}
                      >
                        <Camera className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {onLocateOnSatellite && (
                      <button
                        type="button"
                        onClick={() => onLocateOnSatellite(item.id)}
                        title="Localiser sur la carte OpenStreetMap"
                        aria-label="Localiser sur la carte OpenStreetMap"
                        className="p-1.5 rounded-md border border-slate-200 text-slate-500 hover:text-[#1d4ed8] hover:border-blue-200 hover:bg-blue-50 transition-colors cursor-pointer"
                      >
                        <Satellite className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {readOnly ? (
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border whitespace-nowrap ${
                          isTreated
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            : item.status === 'in_progress'
                              ? 'bg-blue-50 border-blue-200 text-blue-800'
                              : item.reportNature === 'interception'
                                ? 'bg-amber-50 border-amber-200 text-amber-800'
                                : 'bg-rose-50 border-rose-200 text-[#be123c]'
                        }`}
                      >
                        {isTreated ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Traité
                          </>
                        ) : item.status === 'in_progress' ? (
                          <>
                            <Clock className="w-3.5 h-3.5" />
                            En cours
                          </>
                        ) : item.reportNature === 'interception' ? (
                          <>
                            <Clock className="w-3.5 h-3.5" />
                            Interception
                          </>
                        ) : (
                          <>
                            <Clock className="w-3.5 h-3.5" />
                            Signalement
                          </>
                        )}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onToggleStatus(item.id)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                          isTreated
                            ? 'bg-teal-50 border-teal-200 text-[#0f766e] hover:bg-teal-100'
                            : item.status === 'in_progress'
                              ? 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100'
                              : 'bg-rose-50 border-rose-200 text-[#be123c] hover:bg-rose-100'
                        }`}
                        title="Basculer le statut"
                      >
                        {isTreated ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Traité
                          </>
                        ) : item.status === 'in_progress' ? (
                          <>
                            <Clock className="w-3.5 h-3.5" />
                            En cours
                          </>
                        ) : (
                          <>
                            <Clock className="w-3.5 h-3.5" />
                            Non traité
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer action */}
        <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
          <span className="text-xs text-slate-500">
            {readOnly
              ? 'Consultation en lecture seule.'
              : 'Cliquez sur un statut pour mettre à jour la synthèse en direct.'}
          </span>
          <button
            type="button"
            onClick={() => onOpenInRegistry(filter)}
            className="px-3.5 py-2 text-xs font-semibold text-white bg-[#1d4ed8] hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Ouvrir dans le registre
          </button>
        </div>
      </aside>
    </div>
  );
};
