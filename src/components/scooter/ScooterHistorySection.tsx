import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Clock,
  Crosshair,
  History,
  Loader2,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { useI18n } from '../../i18n';
import { AnomalyRecord, TreatmentHistoryItem } from '../../types/anomaly';
import { api } from '../../utils/api';
import { AuthImg } from '../ui';

interface ScooterHistorySectionProps {
  anomalies: AnomalyRecord[];
  userId?: number | null;
  communeFilter: string;
  search: string;
  xlMode: boolean;
  initialMineOnly?: boolean;
  onOpenAnomaly: (id: string) => void;
}

type HistoryTypeFilter = 'all' | 'treated' | 'photos' | 'captures';

function formatHistoryDate(isoOrFr: string, isAr: boolean): string {
  if (!isoOrFr) return '';
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(isoOrFr)) return isoOrFr;
  const parsed = new Date(isoOrFr);
  if (Number.isNaN(parsed.getTime())) return isoOrFr;
  return new Intl.DateTimeFormat(isAr ? 'ar-DZ' : 'fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(parsed);
}

function describeHistoryEvent(
  item: TreatmentHistoryItem,
  isAr: boolean
): {
  label: string;
  toneClass: string;
  icon: typeof CheckCircle2;
  category: Exclude<HistoryTypeFilter, 'all'>;
} {
  if (item.event === 'status_changed' && item.toValue === 'treated') {
    return {
      label: isAr ? 'تم إنهاء المعالجة ✓' : 'Traitement clôturé ✓',
      toneClass: 'text-emerald bg-emerald/12',
      icon: CheckCircle2,
      category: 'treated',
    };
  }
  if (item.event === 'validated') {
    return {
      label: isAr ? 'تم اعتماد المعالجة ✓' : 'Traitement validé ✓',
      toneClass: 'text-emerald bg-emerald/12',
      icon: CheckCircle2,
      category: 'treated',
    };
  }
  if (item.event === 'qualified_interception') {
    return {
      label: isAr ? 'توثيق صورة قبل + GPS' : 'Capté réseaux → Signalé',
      toneClass: 'text-amber bg-amber/12',
      icon: Crosshair,
      category: 'captures',
    };
  }
  if (item.event === 'photo_uploaded') {
    const isAfter = item.toValue === 'apres';
    return {
      label: isAfter
        ? isAr
          ? 'تمت إضافة صورة بعد'
          : 'Photo APRÈS ajoutée'
        : isAr
          ? 'تمت إضافة صورة قبل'
          : 'Photo AVANT ajoutée',
      toneClass: isAfter
        ? 'text-emerald bg-emerald/12'
        : 'text-amber bg-amber/12',
      icon: Camera,
      category: 'photos',
    };
  }
  if (item.event === 'created') {
    return {
      label: isAr ? 'تبليغ جديد مسجل' : 'Point enregistré',
      toneClass: 'text-primary bg-primary/10',
      icon: Plus,
      category: 'captures',
    };
  }
  return {
    label: isAr ? 'تحديث الحالة' : 'Mise à jour dossier',
    toneClass: 'text-primary bg-primary/10',
    icon: Clock,
    category: 'treated',
  };
}

export const ScooterHistorySection: React.FC<ScooterHistorySectionProps> = ({
  anomalies,
  userId,
  communeFilter,
  search,
  xlMode,
  initialMineOnly = false,
  onOpenAnomaly,
}) => {
  const { lang } = useI18n();
  const isAr = lang === 'ar';

  const [serverItems, setServerItems] = useState<TreatmentHistoryItem[] | null>(
    null
  );
  const [loading, setLoading] = useState(false);
  const [mineOnly, setMineOnly] = useState(initialMineOnly);
  const [typeFilter, setTypeFilter] = useState<HistoryTypeFilter>('all');

  const inFlightRef = useRef(false);
  const lastFetchedFingerprintRef = useRef<string | null>(null);

  const historyFingerprint = useMemo(() => {
    let treatedCount = 0;
    let latestUpdate = '';
    for (const a of anomalies) {
      if (a.status === 'treated') treatedCount += 1;
      if (a.updatedAt && a.updatedAt > latestUpdate) {
        latestUpdate = a.updatedAt;
      }
    }
    return `${anomalies.length}:${treatedCount}:${latestUpdate}`;
  }, [anomalies]);

  const fetchHistory = useCallback(async (force = false) => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    if (inFlightRef.current) return;
    if (!force && lastFetchedFingerprintRef.current === historyFingerprint) {
      return;
    }
    inFlightRef.current = true;
    setLoading(true);
    try {
      const res = await api.getTreatmentHistory({ limit: 120 });
      setServerItems(res.history);
      lastFetchedFingerprintRef.current = historyFingerprint;
    } catch {
      // Offline or unreachable: fallback builder below provides timeline seamlessly
    } finally {
      inFlightRef.current = false;
      setLoading(false);
    }
  }, [historyFingerprint]);

  useEffect(() => {
    void fetchHistory(false);
  }, [fetchHistory]);

  const anomalyById = useMemo(() => {
    const map = new Map<string, AnomalyRecord>();
    for (const a of anomalies) map.set(a.id, a);
    return map;
  }, [anomalies]);

  const fallbackItems = useMemo<TreatmentHistoryItem[]>(() => {
    const out: TreatmentHistoryItem[] = [];
    let syntheticId = -1;
    for (const a of anomalies) {
      if (a.status === 'treated') {
        out.push({
          id: syntheticId--,
          anomalyId: a.id,
          reference: a.reference,
          circonscription: a.circonscription,
          commune: a.commune,
          location: a.location,
          domaineAr: a.domaineAr,
          subTypeAr: a.subTypeAr,
          epic: a.epic,
          status: a.status,
          reportNature: a.reportNature,
          userId: a.treatedBy,
          userName: a.treatedByName || undefined,
          userRole: a.treatedByRole || undefined,
          event: 'status_changed',
          fromValue: 'untreated',
          toValue: 'treated',
          comment: a.notes,
          createdAt: a.updatedAt || a.resolvedAt || a.reportedAt,
        });
      }
    }
    return out;
  }, [anomalies]);

  const items = useMemo(() => {
    const source = serverItems !== null ? serverItems : fallbackItems;
    const q = search.trim().toLowerCase();
    return source.filter((item) => {
      if (communeFilter !== 'all' && item.commune !== communeFilter) {
        return false;
      }
      if (mineOnly && userId && item.userId !== userId) {
        return false;
      }
      const meta = describeHistoryEvent(item, isAr);
      if (typeFilter !== 'all' && meta.category !== typeFilter) {
        return false;
      }
      if (q) {
        const hay =
          `${item.reference} ${item.commune} ${item.location} ${item.domaineAr || ''} ${item.userName || ''} ${item.comment || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    serverItems,
    fallbackItems,
    communeFilter,
    mineOnly,
    userId,
    typeFilter,
    isAr,
    search,
  ]);

  return (
    <div className="space-y-3">
      {/* Scope & Action Type Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            aria-pressed={!mineOnly}
            onClick={() => setMineOnly(false)}
            className={`min-h-11 shrink-0 whitespace-nowrap rounded-xl border px-3.5 text-xs font-bold transition-[colors,transform] duration-150 active:scale-[0.98] motion-reduce:transition-none cursor-pointer ${
              !mineOnly
                ? 'border-primary bg-primary text-white'
                : 'border-line bg-surface text-ink hover:bg-canvas-soft'
            }`}
          >
            {isAr ? 'كل السجل' : 'Tout le secteur'}
          </button>
          <button
            type="button"
            aria-pressed={mineOnly}
            onClick={() => setMineOnly(true)}
            className={`min-h-11 shrink-0 whitespace-nowrap rounded-xl border px-3.5 text-xs font-bold transition-[colors,transform] duration-150 active:scale-[0.98] motion-reduce:transition-none cursor-pointer ${
              mineOnly
                ? 'border-primary bg-primary text-white'
                : 'border-line bg-surface text-ink hover:bg-canvas-soft'
            }`}
          >
            {isAr ? 'تدخلاتي فقط' : 'Mes actions'}
          </button>
        </div>

        <button
          type="button"
          onClick={() => void fetchHistory(true)}
          disabled={loading}
          className="inline-flex min-h-11 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 text-xs font-bold text-ink transition-[colors,transform] duration-150 hover:bg-canvas-soft active:scale-[0.98] disabled:opacity-60 motion-reduce:transition-none cursor-pointer"
        >
          {loading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <RefreshCw className="h-4 w-4 text-primary" />
          )}
          <span>{isAr ? 'تحديث السجل' : 'Actualiser'}</span>
        </button>
      </div>

      <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-0.5">
        {(
          [
            { id: 'all' as const, label: isAr ? 'الكل' : 'Toutes actions' },
            {
              id: 'treated' as const,
              label: isAr ? 'المعالجات المنتهية' : 'Clôtures',
            },
            { id: 'photos' as const, label: isAr ? 'الصور' : 'Photos' },
            {
              id: 'captures' as const,
              label: isAr ? 'التقاط وتبليغ' : 'Captures réseaux',
            },
          ] as const
        ).map((opt) => (
          <button
            key={opt.id}
            type="button"
            aria-pressed={typeFilter === opt.id}
            onClick={() => setTypeFilter(opt.id)}
            className={`min-h-11 shrink-0 whitespace-nowrap rounded-xl border px-3.5 text-xs font-bold transition-[colors,transform] duration-150 active:scale-[0.98] motion-reduce:transition-none cursor-pointer ${
              typeFilter === opt.id
                ? 'border-emerald bg-emerald text-white'
                : 'border-line bg-surface text-ink hover:bg-canvas-soft'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {/* Chronological Timeline List */}
      {items.length === 0 ? (
        <div className="ui-card p-8 text-center">
          <History className="mx-auto mb-2 h-9 w-9 text-primary" />
          <p className="text-sm font-bold text-ink">
            {isAr
              ? 'لا توجد عمليات مسجلة في السجل حالياً.'
              : 'Aucune action enregistrée dans l’historique pour ce filtre.'}
          </p>
        </div>
      ) : (
        <div className="grid gap-2.5 lg:grid-cols-2">
          {items.map((item) => {
            const meta = describeHistoryEvent(item, isAr);
            const Icon = meta.icon;
            const linked = anomalyById.get(item.anomalyId);
            const afterThumb =
              linked?.photosApres?.[0]?.url || linked?.photoAfter || null;
            const beforeThumb =
              linked?.photosAvant?.[0]?.url || linked?.photoBefore || null;
            const thumb = afterThumb || beforeThumb;

            return (
              <button
                key={`${item.id}-${item.anomalyId}`}
                type="button"
                onClick={() => onOpenAnomaly(item.anomalyId)}
                style={{
                  contentVisibility: 'auto',
                  containIntrinsicSize: '0 112px',
                }}
                className={`ui-card flex w-full items-start gap-3 text-start transition-[border-color,background-color,transform] duration-150 hover:border-primary/40 hover:bg-canvas-soft/40 active:scale-[0.995] motion-reduce:transition-none cursor-pointer ${
                  xlMode ? 'p-4' : 'p-3.5'
                }`}
              >
                <div
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${meta.toneClass}`}
                >
                  <Icon className="h-5 w-5" />
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-ink">
                      {meta.label}
                    </span>
                    <span className="font-mono-tabular text-[11px] font-semibold text-muted">
                      {formatHistoryDate(item.createdAt, isAr)}
                    </span>
                  </div>

                  <p
                    className={`mt-1 truncate font-bold text-ink ${
                      xlMode ? 'text-base' : 'text-sm'
                    }`}
                  >
                    {item.domaineAr
                      ? `${item.domaineAr}${item.subTypeAr ? ` · ${item.subTypeAr}` : ''}`
                      : item.location}
                  </p>

                  <p className="mt-0.5 truncate text-xs text-muted">
                    {item.commune} · {item.location}
                  </p>

                  {item.comment && (
                    <p className="mt-1 line-clamp-2 text-xs font-medium text-ink/90">
                      « {item.comment} »
                    </p>
                  )}

                  <p className="mt-1 truncate font-mono-tabular text-[11px] font-medium text-muted">
                    {item.reference} · {item.epic}
                    {item.userName ? ` · ${item.userName}` : ''}
                  </p>
                </div>

                {thumb && (
                  <AuthImg
                    src={thumb}
                    alt={item.reference}
                    fallbackIconClassName="h-5 w-5 opacity-60"
                    className="h-14 w-14 shrink-0 rounded-xl bg-canvas-soft object-cover"
                  />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
