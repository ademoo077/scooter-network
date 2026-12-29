import React, { useMemo, useState } from 'react';
import { AlertTriangle, MapPinOff, RotateCcw } from 'lucide-react';
import { CIRCONSCRIPTIONS } from '../../data/anomaliesData';
import { useAuth } from '../../context/AuthContext';
import { isInterceptionModuleEnabled } from '../../utils/qualifyPolicy';
import type {
  AnomalyDomainMeta,
  AnomalyRecord,
  AnomalyTypeMeta,
  CirconscriptionId,
  EpicMeta,
  WeekMeta,
} from '../../types/anomaly';
import { isInAlgiers } from '../../utils/osm';
import { SatellitePointsNoirsView } from '../SatellitePointsNoirsView';
import {
  getInterceptSelectClass,
  getInterceptSurfaceClass,
  getInterceptionVisualState,
  INTERCEPTION_STATE_META,
  INTERCEPTION_STATE_ORDER,
  type InterceptionStateKey,
} from './stateStyles';

interface InterceptionMapViewProps {
  anomalies: AnomalyRecord[];
  weeks: WeekMeta[];
  domains: AnomalyDomainMeta[];
  anomalyTypes: AnomalyTypeMeta[];
  epics: EpicMeta[];
  darkMode: boolean;
  isAr: boolean;
  onSelectAnomaly: (anomaly: AnomalyRecord) => void;
  onInspectUnlocatedInterceptions: () => void;
}

const UNASSIGNED_SCOOTER = '__unassigned__';

export const InterceptionMapView: React.FC<InterceptionMapViewProps> = ({
  anomalies,
  weeks,
  domains,
  anomalyTypes,
  epics,
  darkMode,
  isAr,
  onSelectAnomaly,
  onInspectUnlocatedInterceptions,
}) => {
  const [periodFilter, setPeriodFilter] = useState<string>('all');
  const [stateFilter, setStateFilter] = useState<'all' | InterceptionStateKey>('all');
  const [circFilter, setCircFilter] = useState<'all' | CirconscriptionId>('all');
  const [communeFilter, setCommuneFilter] = useState<string>('all');
  const [domainFilter, setDomainFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [epicFilter, setEpicFilter] = useState<string>('all');
  const [scooterFilter, setScooterFilter] = useState<string>('all');

  const selectedCirc = useMemo(
    () => CIRCONSCRIPTIONS.find((c) => c.id === circFilter) ?? null,
    [circFilter]
  );

  const scooterOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of anomalies) {
      if (a.assignedTo && a.assignedToName) {
        map.set(String(a.assignedTo), a.assignedToName);
      } else if (a.assignedToName) {
        map.set(a.assignedToName, a.assignedToName);
      }
    }
    return Array.from(map.entries())
      .map(([id, label]) => ({ id, label }))
      .sort((a, b) => a.label.localeCompare(b.label, 'fr'));
  }, [anomalies]);

  const filteredAnomalies = useMemo(() => {
    return anomalies.filter((a) => {
      if (periodFilter !== 'all' && a.week !== periodFilter) return false;
      if (stateFilter !== 'all' && getInterceptionVisualState(a) !== stateFilter) {
        return false;
      }
      if (circFilter !== 'all' && a.circonscription !== circFilter) return false;
      if (communeFilter !== 'all' && a.commune !== communeFilter) return false;
      if (domainFilter !== 'all' && String(a.domaineOrdre ?? '') !== domainFilter) {
        return false;
      }
      if (typeFilter !== 'all' && a.type !== typeFilter) return false;
      if (epicFilter !== 'all' && a.epic !== epicFilter) return false;
      if (scooterFilter === UNASSIGNED_SCOOTER) {
        if (a.assignedTo || a.assignedToName) return false;
      } else if (scooterFilter !== 'all') {
        const matchId = a.assignedTo ? String(a.assignedTo) === scooterFilter : false;
        const matchName = a.assignedToName === scooterFilter;
        if (!matchId && !matchName) return false;
      }
      return true;
    });
  }, [
    anomalies,
    periodFilter,
    stateFilter,
    circFilter,
    communeFilter,
    domainFilter,
    typeFilter,
    epicFilter,
    scooterFilter,
  ]);

  const unlocatedInterceptions = useMemo(
    () =>
      filteredAnomalies.filter(
        (a) =>
          getInterceptionVisualState(a) === 'interception' &&
          !(a.coordinates && isInAlgiers(a.coordinates))
      ),
    [filteredAnomalies]
  );

  const hasFilters =
    periodFilter !== 'all' ||
    stateFilter !== 'all' ||
    circFilter !== 'all' ||
    communeFilter !== 'all' ||
    domainFilter !== 'all' ||
    typeFilter !== 'all' ||
    epicFilter !== 'all' ||
    scooterFilter !== 'all';

  const resetFilters = () => {
    setPeriodFilter('all');
    setStateFilter('all');
    setCircFilter('all');
    setCommuneFilter('all');
    setDomainFilter('all');
    setTypeFilter('all');
    setEpicFilter('all');
    setScooterFilter('all');
  };

  const activeWeekLabel =
    periodFilter === 'all'
      ? isAr
        ? 'كل الفترات'
        : 'Toutes périodes'
      : weeks.find((w) => w.id === periodFilter)?.label || periodFilter;

  const cardCls = getInterceptSurfaceClass(darkMode);
  const selectCls = getInterceptSelectClass(darkMode);
  const { settings } = useAuth();
  const canIntercept = isInterceptionModuleEnabled(settings);

  return (
    <div className="space-y-4">
      {/* Unlocated interceptions banner — never invent coordinates */}
      {canIntercept && unlocatedInterceptions.length > 0 && (
        <button
          type="button"
          onClick={onInspectUnlocatedInterceptions}
          className={`flex w-full flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3.5 text-start lg:backdrop-blur-md transition-colors duration-150 cursor-pointer ${
            darkMode
              ? 'border-amber-500/40 bg-[#1a2230] lg:bg-amber-500/12 text-amber-200 hover:bg-amber-500/20'
              : 'border-amber-400 bg-amber-50 text-amber-950 hover:bg-amber-100'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <MapPinOff className="h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
            <div className="text-xs">
              <span className="font-mono font-bold tabular-nums">
                {unlocatedInterceptions.length}
              </span>{' '}
              <span className="font-semibold">
                {isAr
                  ? unlocatedInterceptions.length > 1
                    ? 'اعتراضات غير محددة الموقع (بدون إحداثيات GPS)'
                    : 'اعتراض غير محدد الموقع (بدون إحداثيات GPS)'
                  : unlocatedInterceptions.length > 1
                    ? 'interceptions non localisées (sans GPS)'
                    : 'interception non localisée (sans GPS)'}
              </span>
              <span className={`ms-2 ${darkMode ? 'text-amber-300/80' : 'text-amber-800'}`}>
                {isAr
                  ? '— لا يتم إنشاء أي إحداثيات وهمية. اضغط لعرض القائمة.'
                  : '— aucune coordonnée inventée. Cliquez pour voir leur liste.'}
              </span>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 px-2.5 py-1 text-[11px] font-semibold">
            <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
            {isAr ? 'عرض في السجل' : 'Voir dans le registre'}
          </span>
        </button>
      )}

      {/* Combinable filter bar */}
      <div className={`${cardCls} p-4 space-y-3`}>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setStateFilter('all')}
            className={`min-h-8 rounded-lg border px-2.5 text-[11px] font-semibold cursor-pointer transition-colors duration-150 motion-reduce:transition-none ${
              stateFilter === 'all'
                ? darkMode
                  ? 'border-slate-400 bg-slate-800 text-white'
                  : 'border-ink bg-ink text-white'
                : darkMode
                  ? 'border-slate-700 bg-[#07111f] text-slate-300 hover:border-slate-500'
                  : 'border-line bg-canvas-soft text-muted hover:text-ink'
            }`}
          >
            {isAr ? 'كل الحالات' : 'Tous états'}
          </button>
          {INTERCEPTION_STATE_ORDER.map((k) => {
            const meta = INTERCEPTION_STATE_META[k];
            const Icon = meta.Icon;
            const active = stateFilter === k;
            return (
              <button
                key={k}
                type="button"
                onClick={() => setStateFilter(k)}
                className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold cursor-pointer transition-colors duration-150 motion-reduce:transition-none ${
                  active
                    ? darkMode
                      ? meta.activeChipDark
                      : meta.activeChipLight
                    : darkMode
                      ? 'border-slate-700 bg-[#07111f] text-slate-300 hover:border-slate-500'
                      : 'border-line bg-canvas-soft text-muted hover:text-ink'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{isAr ? meta.shortAr : meta.shortFr}</span>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7">
          <select
            value={periodFilter}
            onChange={(e) => setPeriodFilter(e.target.value)}
            aria-label={isAr ? 'الفترة' : 'Période'}
            className={selectCls}
          >
            <option value="all">{isAr ? 'كل الفترات' : 'Toutes périodes'}</option>
            {weeks.map((w) => (
              <option key={w.id} value={w.id}>
                {w.id} · {w.shortPeriodLabel ?? w.periodLabel}
              </option>
            ))}
          </select>

          <select
            value={circFilter}
            onChange={(e) => {
              setCircFilter(e.target.value as 'all' | CirconscriptionId);
              setCommuneFilter('all');
            }}
            aria-label={isAr ? 'المقاطعة' : 'Circonscription'}
            className={selectCls}
          >
            <option value="all">{isAr ? 'كل المقاطعات' : 'Toutes CA (14)'}</option>
            {CIRCONSCRIPTIONS.map((c) => (
              <option key={c.id} value={c.id}>
                {isAr ? c.labelAr : c.label}
              </option>
            ))}
          </select>

          <select
            value={communeFilter}
            onChange={(e) => setCommuneFilter(e.target.value)}
            disabled={!selectedCirc}
            aria-label={isAr ? 'البلدية' : 'Commune'}
            className={`${selectCls} disabled:opacity-50`}
          >
            <option value="all">{isAr ? 'كل البلديات' : 'Toutes communes'}</option>
            {(selectedCirc?.communes ?? []).map((cm) => (
              <option key={cm} value={cm}>
                {cm}
              </option>
            ))}
          </select>

          <select
            value={domainFilter}
            onChange={(e) => setDomainFilter(e.target.value)}
            aria-label={isAr ? 'المجال' : 'Domaine'}
            className={selectCls}
          >
            <option value="all">{isAr ? 'كل المجالات' : 'Tous domaines'}</option>
            {domains.map((d) => (
              <option key={d.ordre} value={String(d.ordre)}>
                {isAr ? d.domaineAr : d.labelFr || d.domaineAr}
              </option>
            ))}
          </select>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            aria-label={isAr ? 'النوع' : 'Type'}
            className={selectCls}
          >
            <option value="all">{isAr ? 'كل الأنواع' : 'Tous types'}</option>
            {anomalyTypes.map((tp) => (
              <option key={tp.id} value={tp.id}>
                {isAr ? tp.labelAr : tp.labelFr}
              </option>
            ))}
          </select>

          <select
            value={epicFilter}
            onChange={(e) => setEpicFilter(e.target.value)}
            aria-label="EPIC"
            className={selectCls}
          >
            <option value="all">{isAr ? 'كل المؤسسات' : 'Tous EPIC'}</option>
            {epics.map((ep) => (
              <option key={ep.code} value={ep.code}>
                {ep.displayCode || ep.code}
              </option>
            ))}
          </select>

          <select
            value={scooterFilter}
            onChange={(e) => setScooterFilter(e.target.value)}
            aria-label={isAr ? 'الدراجة' : 'Scooter'}
            className={selectCls}
          >
            <option value="all">{isAr ? 'كل الدراجات' : 'Tous scooters'}</option>
            <option value={UNASSIGNED_SCOOTER}>
              {isAr ? 'غير مسندة' : 'Non attribuée'}
            </option>
            {scooterOptions.map((sc) => (
              <option key={sc.id} value={sc.id}>
                {sc.label}
              </option>
            ))}
          </select>
        </div>

        {hasFilters && (
          <div className="flex items-center justify-between text-xs">
            <span className={darkMode ? 'text-slate-400' : 'text-muted'}>
              <span className="font-mono font-semibold tabular-nums">
                {filteredAnomalies.length}
              </span>{' '}
              {isAr ? 'بلاغ مطابق' : 'dossier(s) filtré(s)'}
            </span>
            <button
              type="button"
              onClick={resetFilters}
              className={`inline-flex items-center gap-1 font-medium cursor-pointer hover:underline ${
                darkMode ? 'text-slate-300' : 'text-muted'
              }`}
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isAr ? 'إعادة تعيين' : 'Réinitialiser'}</span>
            </button>
          </div>
        )}
      </div>

      <SatellitePointsNoirsView
        weekLabel={activeWeekLabel}
        anomalies={filteredAnomalies}
        embedded
        readOnly
        fourStateMode
        darkMode={darkMode}
        isAr={isAr}
        onInspectAnomaly={onSelectAnomaly}
        onToggleStatus={() => {
          // Read-only role
        }}
        onAssignCoordinates={() => {
          // Read-only role
        }}
        onOpenNewWithLocation={() => {
          // Interceptions cannot be placed on map with GPS
        }}
      />
    </div>
  );
};
