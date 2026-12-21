import React, { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  Eye,
  Info,
  Megaphone,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Search,
  Send,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { CIRCONSCRIPTIONS } from '../../data/anomaliesData';
import { useI18n } from '../../i18n';
import type {
  CirconscriptionId,
  FleetBroadcastCommuneTarget,
  FleetBroadcastPriority,
  FleetBroadcastReceiptRecord,
  FleetBroadcastReceiptSummary,
  FleetBroadcastRecord,
  FleetBroadcastTargetType,
  ScooterTelemetrySnapshot,
  SectionRecord,
} from '../../types/anomaly';
import { api } from '../../utils/api';
import { ScooterLogo } from '../ScooterLogo';
import {
  CONTENT_VISIBILITY_ITEM_STYLE,
  formatShortDateTime,
  getDirectionInputClass,
  getDirectionSurfaceClass,
} from './directionHelpers';
import type { DirectionCoveragePayload } from './DirectionTerritoryScreen';

interface DirectionBroadcastScreenProps {
  isDark: boolean;
  online: boolean;
  telemetry: ScooterTelemetrySnapshot | null;
  coverage: DirectionCoveragePayload | null;
  receiptUpdateEvent?: {
    broadcastId: number;
    receiptSummary: FleetBroadcastReceiptSummary;
    seq: number;
  } | null;
}

interface PresetTemplate {
  id: string;
  labelFr: string;
  labelAr: string;
  titleFr: string;
  titleAr: string;
  messageFr: string;
  messageAr: string;
  priority: FleetBroadcastPriority;
}

const PRESET_TEMPLATES: PresetTemplate[] = [
  {
    id: 'special-op',
    labelFr: 'Opération spéciale',
    labelAr: 'عملية خاصة',
    titleFr: 'Opération spéciale terrain',
    titleAr: 'عملية خاصة ميدانية',
    messageFr:
      'Mobilisation générale : priorisez les axes principaux et les points noirs critiques avec photos AVANT/APRÈS et position GPS.',
    messageAr:
      'تعبئة عامة: أعطوا الأولوية للمحاور الرئيسية والنقاط السوداء الحرجة مع صور قبل/بعد وتحديد الموقع.',
    priority: 'urgent',
  },
  {
    id: 'priority-zone',
    labelFr: 'Zone prioritaire',
    labelAr: 'منطقة ذات أولوية',
    titleFr: 'Zone prioritaire du jour',
    titleAr: 'منطقة الأولوية اليوم',
    messageFr:
      'Merci de concentrer les tournées matinales sur les signalements ouverts et les alertes réseaux sociaux de votre secteur.',
    messageAr:
      'يرجى تركيز الجولات الصباحية على البلاغات المفتوحة وتنبيهات الشبكات الاجتماعية في قطاعكم.',
    priority: 'normal',
  },
  {
    id: 'quality',
    labelFr: 'Consigne qualité',
    labelAr: 'تعليمة الجودة',
    titleFr: 'Rappel qualité des preuves',
    titleAr: 'تذكير بجودة الإثباتات',
    messageFr:
      'Veillez à garder la géolocalisation active et à cadrer clairement chaque photo AVANT et APRÈS intervention.',
    messageAr:
      'يرجى إبقاء خدمة تحديد الموقع مفعلة والتقاط صور واضحة قبل وبعد كل تدخل.',
    priority: 'info',
  },
  {
    id: 'weather',
    labelFr: 'Alerte météo',
    labelAr: 'تنبيه جوي',
    titleFr: 'Vigilance météo & sécurité',
    titleAr: 'اليقظة الجوية والسلامة',
    messageFr:
      'Conditions météo défavorables : adaptez votre vitesse, portez vos équipements et signalez toute obstruction de voie.',
    messageAr:
      'ظروف جوية صعبة: يرجى تخفيض السرعة وارتداء معدات السلامة والإبلاغ عن أي عائق في الطريق.',
    priority: 'urgent',
  },
];

const DURATION_OPTIONS = [
  { value: '4', key: 'directionBroadcastDuration4h' as const },
  { value: '12', key: 'directionBroadcastDuration12h' as const },
  { value: '24', key: 'directionBroadcastDuration24h' as const },
  { value: '48', key: 'directionBroadcastDuration48h' as const },
  { value: '72', key: 'directionBroadcastDuration72h' as const },
  { value: 'none', key: 'directionBroadcastDurationNone' as const },
];

export const DirectionBroadcastScreen: React.FC<DirectionBroadcastScreenProps> =
  React.memo(function DirectionBroadcastScreen({
    isDark,
    online,
    telemetry,
    coverage,
    receiptUpdateEvent,
  }) {
    const { t, lang } = useI18n();
    const isAr = lang === 'ar';

  const [broadcasts, setBroadcasts] = useState<FleetBroadcastRecord[]>([]);
  const [sections, setSections] = useState<SectionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Composer state
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [priority, setPriority] = useState<FleetBroadcastPriority>('urgent');
  const [targetType, setTargetType] = useState<FleetBroadcastTargetType>('all');
  const [targetSectionId, setTargetSectionId] = useState<string>('');
  const [targetCirconscription, setTargetCirconscription] = useState<CirconscriptionId>(
    CIRCONSCRIPTIONS[0]?.id ?? 'alger-centre'
  );
  const [selectedCommunes, setSelectedCommunes] = useState<FleetBroadcastCommuneTarget[]>([]);
  const [selectedUserIds, setSelectedUserIds] = useState<number[]>([]);
  const [communeSearch, setCommuneSearch] = useState('');
  const [scooterSearch, setScooterSearch] = useState('');
  const deferredCommuneSearch = useDeferredValue(communeSearch);
  const deferredScooterSearch = useDeferredValue(scooterSearch);
  const [expiresInHours, setExpiresInHours] = useState<string>('24');

  const [formError, setFormError] = useState<string | null>(null);
  const [feedbackOk, setFeedbackOk] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  // Mobile pane toggle & history status filter
  const [mobilePane, setMobilePane] = useState<'compose' | 'history'>('compose');
  const [historyFilter, setHistoryFilter] = useState<'all' | 'active' | 'inactive' | 'expired'>('all');

  // Receipts modal state
  const [receiptsFor, setReceiptsFor] = useState<FleetBroadcastRecord | null>(null);
  const [receiptsSummary, setReceiptsSummary] = useState<FleetBroadcastReceiptSummary | null>(null);
  const [receiptsList, setReceiptsList] = useState<FleetBroadcastReceiptRecord[]>([]);
  const [receiptsLoading, setReceiptsLoading] = useState(false);
  const [receiptsError, setReceiptsError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [bcRes, secRes] = await Promise.all([
        api.listAdminBroadcasts(),
        api.listSections().catch(() => ({ sections: [] as SectionRecord[] })),
      ]);
      setBroadcasts(bcRes.broadcasts);
      setSections(secRes.sections);
      setTargetSectionId((prev) =>
        prev || (secRes.sections[0] ? String(secRes.sections[0].id) : '')
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : t('directionErrorLoad'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Close dialogs with Escape key
  useEffect(() => {
    if (!confirmOpen && !receiptsFor) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (receiptsFor) setReceiptsFor(null);
        else if (confirmOpen && !sending) setConfirmOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmOpen, receiptsFor, sending]);

  // Apply live receipt updates pushed via WebSocket
  useEffect(() => {
    if (!receiptUpdateEvent) return;
    setBroadcasts((prev) =>
      prev.map((b) =>
        b.id === receiptUpdateEvent.broadcastId
          ? { ...b, receiptSummary: receiptUpdateEvent.receiptSummary }
          : b
      )
    );
    if (receiptsFor && receiptsFor.id === receiptUpdateEvent.broadcastId) {
      setReceiptsSummary(receiptUpdateEvent.receiptSummary);
      void api
        .getBroadcastReceipts(receiptsFor.id)
        .then((res) => {
          setReceiptsSummary(res.receiptSummary);
          setReceiptsList(res.receipts);
        })
        .catch(() => {
          // ignore silent background refresh failure
        });
    }
  }, [receiptUpdateEvent, receiptsFor]);

  const allCommuneOptions = useMemo(() => {
    const q = deferredCommuneSearch.trim().toLowerCase();
    const list: Array<{
      circonscriptionId: CirconscriptionId;
      caLabel: string;
      commune: string;
      communeAr: string;
    }> = [];
    for (const ca of CIRCONSCRIPTIONS) {
      for (const com of ca.communeDetails) {
        if (
          q &&
          !com.nameFr.toLowerCase().includes(q) &&
          !com.nameAr.toLowerCase().includes(q) &&
          !ca.label.toLowerCase().includes(q)
        ) {
          continue;
        }
        list.push({
          circonscriptionId: ca.id,
          caLabel: isAr ? ca.labelAr : ca.label,
          commune: com.nameFr,
          communeAr: com.nameAr,
        });
      }
    }
    return list;
  }, [deferredCommuneSearch, isAr]);

  const scooterUnits = useMemo(() => {
    const units = telemetry?.units ?? [];
    const q = deferredScooterSearch.trim().toLowerCase();
    return [...units]
      .filter((u) => {
        if (!q) return true;
        return (
          u.fullName.toLowerCase().includes(q) ||
          u.username.toLowerCase().includes(q) ||
          (u.sectionName ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
  }, [telemetry, deferredScooterSearch]);

  const toggleCommune = (circonscriptionId: CirconscriptionId, commune: string) => {
    setSelectedCommunes((prev) => {
      const exists = prev.some(
        (item) => item.circonscriptionId === circonscriptionId && item.commune === commune
      );
      if (exists) {
        return prev.filter(
          (item) => !(item.circonscriptionId === circonscriptionId && item.commune === commune)
        );
      }
      return [...prev, { circonscriptionId, commune }];
    });
  };

  const toggleScooter = (userId: number) => {
    setSelectedUserIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  };

  const estimatedRecipients = useMemo<number | null>(() => {
    const units = telemetry?.units ?? [];
    if (targetType === 'scooter') return selectedUserIds.length;
    if (targetType === 'commune') {
      if (selectedCommunes.length === 0) return 0;
      if (!coverage) return null;
      const set = new Set<number>();
      for (const target of selectedCommunes) {
        const entry = coverage.coverage.find(
          (c) =>
            c.circonscriptionId === target.circonscriptionId && c.commune === target.commune
        );
        if (entry) {
          for (const s of entry.assignedScooters) set.add(s.userId);
        }
      }
      return set.size;
    }
    if (targetType === 'all') {
      return units.filter((u) => u.active).length || null;
    }
    if (targetType === 'section') {
      const secId = Number(targetSectionId);
      if (!secId) return 0;
      return units.filter((u) => u.active && u.sectionId === secId).length;
    }
    if (targetType === 'circonscription') {
      return units.filter(
        (u) => u.active && u.circonscriptions.includes(targetCirconscription)
      ).length;
    }
    return null;
  }, [targetType, selectedUserIds, selectedCommunes, coverage, telemetry, targetSectionId, targetCirconscription]);

  const targetSummaryText = useMemo(() => {
    if (targetType === 'all') return t('directionBroadcastTargetAll');
    if (targetType === 'section') {
      const sec = sections.find((s) => String(s.id) === targetSectionId);
      return sec ? `${t('directionBroadcastTargetSection')} · ${sec.name}` : t('directionBroadcastTargetSection');
    }
    if (targetType === 'circonscription') {
      const ca = CIRCONSCRIPTIONS.find((c) => c.id === targetCirconscription);
      return ca ? `${t('directionBroadcastTargetCa')} · ${isAr ? ca.labelAr : ca.label}` : t('directionBroadcastTargetCa');
    }
    if (targetType === 'commune') {
      return `${selectedCommunes.length} ${t('directionBroadcastTargetCommune').toLowerCase()}`;
    }
    return `${selectedUserIds.length} ${t('directionBroadcastTargetScooter').toLowerCase()}`;
  }, [targetType, sections, targetSectionId, targetCirconscription, selectedCommunes.length, selectedUserIds.length, t, isAr]);

  const applyPreset = (preset: PresetTemplate) => {
    setTitle(isAr ? preset.titleAr : preset.titleFr);
    setMessage(isAr ? preset.messageAr : preset.messageFr);
    setPriority(preset.priority);
    setFormError(null);
    setFeedbackOk(null);
  };

  const handlePrepareSend = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFeedbackOk(null);
    if (!title.trim() || !message.trim()) {
      setFormError(t('directionBroadcastValidationMissing'));
      return;
    }
    if (targetType === 'section' && !targetSectionId) {
      setFormError(t('directionBroadcastValidationTarget'));
      return;
    }
    if (targetType === 'commune' && selectedCommunes.length === 0) {
      setFormError(t('directionBroadcastValidationTarget'));
      return;
    }
    if (targetType === 'scooter' && selectedUserIds.length === 0) {
      setFormError(t('directionBroadcastValidationTarget'));
      return;
    }
    setConfirmOpen(true);
  };

  const handleConfirmSend = async () => {
    setSending(true);
    setFormError(null);
    try {
      const res = await api.createBroadcast({
        title: title.trim(),
        message: message.trim(),
        priority,
        targetType,
        targetSectionId: targetType === 'section' ? Number(targetSectionId) : null,
        targetCirconscription: targetType === 'circonscription' ? targetCirconscription : null,
        targetCommunes: targetType === 'commune' ? selectedCommunes : undefined,
        targetUserIds: targetType === 'scooter' ? selectedUserIds : undefined,
        expiresInHours: expiresInHours === 'none' ? null : Number(expiresInHours),
      });
      setBroadcasts((prev) => [res.broadcast, ...prev]);
      setTitle('');
      setMessage('');
      setSelectedCommunes([]);
      setSelectedUserIds([]);
      setConfirmOpen(false);
      setFeedbackOk(t('directionBroadcastSentOk'));
      setHistoryFilter('all');
      setMobilePane('history');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : t('directionErrorLoad'));
      setConfirmOpen(false);
    } finally {
      setSending(false);
    }
  };

  const handleToggleActive = async (item: FleetBroadcastRecord) => {
    setBusyId(item.id);
    try {
      const res = await api.toggleBroadcast(item.id, !item.active);
      setBroadcasts((prev) => prev.map((b) => (b.id === item.id ? res.broadcast : b)));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('directionErrorLoad'));
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: number) => {
    setBusyId(id);
    try {
      await api.deleteBroadcast(id);
      setBroadcasts((prev) => prev.filter((b) => b.id !== id));
      setConfirmDeleteId(null);
      if (receiptsFor?.id === id) setReceiptsFor(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('directionErrorLoad'));
    } finally {
      setBusyId(null);
    }
  };

  const openReceipts = async (item: FleetBroadcastRecord) => {
    setReceiptsFor(item);
    setReceiptsSummary(item.receiptSummary ?? null);
    setReceiptsList([]);
    setReceiptsError(null);
    setReceiptsLoading(true);
    try {
      const res = await api.getBroadcastReceipts(item.id);
      setReceiptsSummary(res.receiptSummary);
      setReceiptsList(res.receipts);
    } catch (err) {
      setReceiptsError(err instanceof Error ? err.message : t('directionErrorLoad'));
    } finally {
      setReceiptsLoading(false);
    }
  };

  const formatTargetLabel = (b: FleetBroadcastRecord) => {
    if (b.targetType === 'all') return t('directionBroadcastTargetAll');
    if (b.targetType === 'section') {
      return b.targetSectionName || t('directionBroadcastTargetSection');
    }
    if (b.targetType === 'circonscription') {
      const ca = CIRCONSCRIPTIONS.find((c) => c.id === b.targetCirconscription);
      return ca ? (isAr ? ca.labelAr : ca.label) : b.targetCirconscription || 'CA';
    }
    if (b.targetType === 'commune') {
      const list = b.targetCommunes ?? [];
      if (list.length === 0) return t('directionBroadcastTargetCommune');
      if (list.length <= 2) return list.map((c) => c.commune).join(', ');
      return `${list[0].commune}, ${list[1].commune} +${list.length - 2}`;
    }
    const count = b.targetUserIds?.length ?? 0;
    return `${count} ${t('directionBroadcastTargetScooter').toLowerCase()}`;
  };

  const formatDateTime = (iso?: string | null) => formatShortDateTime(iso, isAr);

  const getPriorityMeta = (p: FleetBroadcastPriority) => {
    if (p === 'urgent') {
      return {
        label: t('directionBroadcastPriorityUrgent'),
        color: isDark ? 'text-red-300' : 'text-red-700',
        Icon: AlertTriangle,
      };
    }
    if (p === 'info') {
      return {
        label: t('directionBroadcastPriorityInfo'),
        color: isDark ? 'text-[#7aa7ff]' : 'text-[#0b3a8f]',
        Icon: Info,
      };
    }
    return {
      label: t('directionBroadcastPriorityNormal'),
      color: isDark ? 'text-amber-300' : 'text-amber-700',
      Icon: Megaphone,
    };
  };

  const nowMs = Date.now();

  const historyCounts = useMemo(() => {
    let active = 0;
    let inactive = 0;
    let expired = 0;
    for (const b of broadcasts) {
      const isExp = b.expiresAt !== null && Date.parse(b.expiresAt) <= nowMs;
      if (isExp) expired += 1;
      else if (b.active) active += 1;
      else inactive += 1;
    }
    return { all: broadcasts.length, active, inactive, expired };
  }, [broadcasts, nowMs]);

  const filteredBroadcasts = useMemo(() => {
    if (historyFilter === 'all') return broadcasts;
    return broadcasts.filter((b) => {
      const isExp = b.expiresAt !== null && Date.parse(b.expiresAt) <= nowMs;
      if (historyFilter === 'expired') return isExp;
      if (historyFilter === 'active') return !isExp && b.active;
      return !isExp && !b.active;
    });
  }, [broadcasts, historyFilter, nowMs]);

  const cardClass = getDirectionSurfaceClass(isDark);
  const inputClass = getDirectionInputClass(isDark);

  const primaryText = isDark ? 'text-white' : 'text-slate-950';
  const mutedText = isDark ? 'text-slate-300' : 'text-slate-600';
  const subtleText = isDark ? 'text-slate-400' : 'text-slate-500';
  const dividerClass = isDark ? 'border-white/10' : 'border-slate-200';

  return (
    <div className="w-full min-w-0 max-w-full space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h2 className={`text-lg font-bold tracking-tight ${primaryText}`}>
            {t('directionNavBroadcast')}
          </h2>
          <p className={`text-xs break-words ${subtleText}`}>
            {t('directionBroadcastSubtitle')}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadData()}
          className={`inline-flex min-h-[44px] whitespace-nowrap shrink-0 items-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold transition-colors motion-reduce:transition-none cursor-pointer ${
            isDark
              ? 'border-white/12 bg-white/5 text-slate-200 hover:bg-white/10'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${loading ? 'animate-spin motion-reduce:animate-none' : ''}`}
            aria-hidden="true"
          />
          {t('directionRefresh')}
        </button>
      </div>

      {!online ? (
        <div
          role="status"
          className={`rounded-xl border px-4 py-2.5 text-xs font-medium ${
            isDark
              ? 'border-amber-400/30 bg-amber-500/15 text-amber-200'
              : 'border-amber-300 bg-amber-50 text-amber-900'
          }`}
        >
          {t('directionBroadcastOfflineDisabled')}
        </div>
      ) : null}

      {/* Mobile View Switcher (Compose / History) */}
      <div
        role="tablist"
        aria-label={t('directionNavBroadcast')}
        className={`grid w-full min-w-0 grid-cols-2 gap-1 rounded-xl border p-1 lg:hidden ${
          isDark ? 'border-white/10 bg-[#09182b]' : 'border-slate-200 bg-white'
        }`}
      >
        <button
          type="button"
          role="tab"
          aria-selected={mobilePane === 'compose'}
          onClick={() => setMobilePane('compose')}
          className={`inline-flex min-h-[44px] min-w-0 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-semibold transition-colors motion-reduce:transition-none cursor-pointer ${
            mobilePane === 'compose'
              ? 'bg-[#0b3a8f] text-white'
              : mutedText
          }`}
        >
          <Megaphone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">{isAr ? 'رسالة جديدة' : 'Nouveau'}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobilePane === 'history'}
          onClick={() => setMobilePane('history')}
          className={`inline-flex min-h-[44px] min-w-0 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-semibold transition-colors motion-reduce:transition-none cursor-pointer ${
            mobilePane === 'history'
              ? 'bg-[#0b3a8f] text-white'
              : mutedText
          }`}
        >
          <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">{isAr ? 'السجل' : 'Historique'}</span>
          <span className="shrink-0 tabular-nums opacity-85">({broadcasts.length})</span>
        </button>
      </div>

      <div className="grid w-full min-w-0 gap-4 lg:grid-cols-12 lg:items-start">
        {/* Composer */}
        <section
          className={`${cardClass} w-full min-w-0 max-w-full overflow-hidden p-3.5 sm:p-5 lg:col-span-5 lg:sticky lg:top-20 ${
            mobilePane === 'compose' ? 'block' : 'hidden lg:block'
          }`}
        >
          <form onSubmit={handlePrepareSend} className="min-w-0 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className={`inline-flex min-w-0 items-center gap-2 text-sm font-bold ${primaryText}`}>
                <Megaphone
                  className={`h-4 w-4 shrink-0 ${isDark ? 'text-[#7aa7ff]' : 'text-[#0b3a8f]'}`}
                  aria-hidden="true"
                />
                <span className="truncate">{t('directionBroadcastNewTitle')}</span>
              </h3>
              {estimatedRecipients !== null ? (
                <span
                  className={`inline-flex whitespace-nowrap shrink-0 items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                    isDark
                      ? 'bg-[#0b3a8f]/25 text-[#9bc0ff]'
                      : 'bg-[#0b3a8f]/10 text-[#0b3a8f]'
                  }`}
                >
                  <Users className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {estimatedRecipients} {t('directionBroadcastRecipientsEst').toLowerCase()}
                  </span>
                </span>
              ) : null}
            </div>

            {/* Presets */}
            <div className="min-w-0 space-y-1.5">
              <span className={`block text-[11px] font-medium ${subtleText}`}>
                {t('directionBroadcastPresets')}
              </span>
              <div className="flex min-w-0 flex-wrap gap-1.5">
                {PRESET_TEMPLATES.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset)}
                    className={`min-h-[40px] max-w-full rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold leading-tight text-start transition-colors motion-reduce:transition-none cursor-pointer ${
                      isDark
                        ? 'border-white/12 bg-white/[0.04] text-slate-200 hover:bg-white/10'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {isAr ? preset.labelAr : preset.labelFr}
                  </button>
                ))}
              </div>
            </div>

            {/* Title */}
            <label className="block space-y-1">
              <span className={`text-xs font-medium ${mutedText}`}>
                {t('directionBroadcastFieldTitle')}
              </span>
              <input
                type="text"
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t('directionBroadcastFieldTitlePh')}
                className={inputClass}
              />
            </label>

            {/* Message */}
            <label className="block space-y-1">
              <span className="flex items-center justify-between text-xs">
                <span className={`font-medium ${mutedText}`}>
                  {t('directionBroadcastFieldMessage')}
                </span>
                <span className={`text-[11px] tabular-nums ${subtleText}`}>
                  {message.length}/600
                </span>
              </span>
              <textarea
                rows={3}
                maxLength={600}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder={t('directionBroadcastFieldMessagePh')}
                className={`${inputClass} min-h-[88px] py-2.5 resize-y`}
              />
            </label>

            {/* Priority & Duration */}
            <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
              <div className="min-w-0 space-y-1">
                <span className={`block text-xs font-medium ${mutedText}`}>
                  {t('directionBroadcastFieldPriority')}
                </span>
                <div className="flex min-w-0 flex-wrap gap-1.5">
                  {(['urgent', 'normal', 'info'] as const).map((p) => {
                    const active = priority === p;
                    const meta = getPriorityMeta(p);
                    return (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setPriority(p)}
                        aria-pressed={active}
                        className={`min-h-[44px] min-w-fit flex-1 whitespace-nowrap rounded-xl border px-2.5 text-xs font-semibold transition-colors motion-reduce:transition-none cursor-pointer ${
                          active
                            ? p === 'urgent'
                              ? isDark
                                ? 'border-red-500/60 bg-red-500/20 text-red-300'
                                : 'border-red-500/50 bg-red-50 text-red-700'
                              : p === 'info'
                                ? 'border-[#7aa7ff]/60 bg-[#0b3a8f] text-white'
                                : isDark
                                  ? 'border-amber-500/60 bg-amber-500/20 text-amber-300'
                                  : 'border-amber-500/50 bg-amber-50 text-amber-800'
                            : isDark
                              ? 'border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.07]'
                              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {meta.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="block min-w-0 space-y-1">
                <span className={`block text-xs font-medium ${mutedText}`}>
                  {t('directionBroadcastFieldDuration')}
                </span>
                <select
                  value={expiresInHours}
                  onChange={(e) => setExpiresInHours(e.target.value)}
                  className={inputClass}
                >
                  {DURATION_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {t(opt.key)}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* Target Type */}
            <div className="min-w-0 space-y-2">
              <span className={`block text-xs font-medium ${mutedText}`}>
                {t('directionBroadcastFieldTarget')}
              </span>
              <div className="flex min-w-0 flex-wrap gap-1.5">
                {(
                  [
                    { id: 'all', label: t('directionBroadcastTargetAll') },
                    { id: 'section', label: t('directionBroadcastTargetSection') },
                    { id: 'circonscription', label: t('directionBroadcastTargetCa') },
                    { id: 'commune', label: t('directionBroadcastTargetCommune') },
                    { id: 'scooter', label: t('directionBroadcastTargetScooter') },
                  ] as const
                ).map((item) => {
                  const active = targetType === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setTargetType(item.id);
                        setFormError(null);
                      }}
                      aria-pressed={active}
                      className={`min-h-[42px] max-w-full rounded-xl border px-3 text-xs font-semibold leading-tight transition-colors motion-reduce:transition-none cursor-pointer ${
                        active
                          ? 'border-[#0b3a8f] bg-[#0b3a8f] text-white'
                          : isDark
                            ? 'border-white/12 bg-white/[0.03] text-slate-300 hover:bg-white/[0.08]'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>

              {/* Conditional Target Picker */}
              {targetType === 'section' ? (
                <select
                  value={targetSectionId}
                  onChange={(e) => setTargetSectionId(e.target.value)}
                  aria-label={t('directionBroadcastSelectSection')}
                  className={inputClass}
                >
                  <option value="">{t('directionBroadcastSelectSection')}</option>
                  {sections.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              ) : null}

              {targetType === 'circonscription' ? (
                <select
                  value={targetCirconscription}
                  onChange={(e) =>
                    setTargetCirconscription(e.target.value as CirconscriptionId)
                  }
                  aria-label={t('directionBroadcastSelectCa')}
                  className={inputClass}
                >
                  {CIRCONSCRIPTIONS.map((ca) => (
                    <option key={ca.id} value={ca.id}>
                      {isAr ? ca.labelAr : ca.label}
                    </option>
                  ))}
                </select>
              ) : null}

              {targetType === 'commune' ? (
                <div className="space-y-2">
                  <div className="relative">
                    <Search
                      className={`pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 start-3 ${subtleText}`}
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={communeSearch}
                      onChange={(e) => setCommuneSearch(e.target.value)}
                      placeholder={t('directionBroadcastSearchCommunes')}
                      className={`${inputClass} min-h-[44px] ps-9 text-sm sm:text-xs`}
                    />
                  </div>
                  {selectedCommunes.length > 0 ? (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className={`text-[11px] font-medium tabular-nums ${isDark ? 'text-[#7aa7ff]' : 'text-[#0b3a8f]'}`}>
                        {selectedCommunes.length} {t('directionBroadcastSelectedCount')} :{' '}
                        {selectedCommunes.slice(0, 4).map((c) => c.commune).join(', ')}
                        {selectedCommunes.length > 4 ? ` +${selectedCommunes.length - 4}` : ''}
                      </p>
                      <button
                        type="button"
                        onClick={() => setSelectedCommunes([])}
                        className={`min-h-[32px] whitespace-nowrap shrink-0 text-[11px] font-semibold underline-offset-2 hover:underline cursor-pointer ${mutedText}`}
                      >
                        {isAr ? 'مسح الكل' : 'Tout effacer'}
                      </button>
                    </div>
                  ) : null}
                  <div
                    className={`max-h-52 sm:max-h-60 overflow-y-auto rounded-xl border divide-y ${dividerClass} ${
                      isDark ? 'bg-[#07111f]/60' : 'bg-slate-50/70'
                    }`}
                  >
                    {allCommuneOptions.map((item) => {
                      const checked = selectedCommunes.some(
                        (s) =>
                          s.circonscriptionId === item.circonscriptionId &&
                          s.commune === item.commune
                      );
                      return (
                        <button
                          key={`${item.circonscriptionId}::${item.commune}`}
                          type="button"
                          onClick={() => toggleCommune(item.circonscriptionId, item.commune)}
                          className={`flex min-h-[44px] w-full items-center justify-between gap-2 px-3 py-2 text-start text-xs cursor-pointer ${
                            checked
                              ? isDark
                                ? 'bg-[#0b3a8f]/28 text-white'
                                : 'bg-[#0b3a8f]/10 text-[#0b3a8f]'
                              : isDark
                                ? 'text-slate-200 hover:bg-white/[0.05]'
                                : 'text-slate-800 hover:bg-white'
                          }`}
                        >
                          <div className="min-w-0">
                            <span className="font-semibold">
                              {isAr ? item.communeAr : item.commune}
                            </span>
                            <span className={`ms-1.5 text-[11px] ${subtleText}`}>
                              · {item.caLabel}
                            </span>
                          </div>
                          {checked ? (
                            <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {targetType === 'scooter' ? (
                <div className="space-y-2">
                  <div className="relative">
                    <Search
                      className={`pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 start-3 ${subtleText}`}
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={scooterSearch}
                      onChange={(e) => setScooterSearch(e.target.value)}
                      placeholder={t('directionBroadcastSearchScooters')}
                      className={`${inputClass} min-h-[44px] ps-9 text-sm sm:text-xs`}
                    />
                  </div>
                  {selectedUserIds.length > 0 ? (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className={`text-[11px] font-medium tabular-nums ${isDark ? 'text-[#7aa7ff]' : 'text-[#0b3a8f]'}`}>
                        {selectedUserIds.length} {t('directionBroadcastSelectedCount')}
                      </p>
                      <button
                        type="button"
                        onClick={() => setSelectedUserIds([])}
                        className={`min-h-[32px] whitespace-nowrap shrink-0 text-[11px] font-semibold underline-offset-2 hover:underline cursor-pointer ${mutedText}`}
                      >
                        {isAr ? 'مسح الكل' : 'Tout effacer'}
                      </button>
                    </div>
                  ) : null}
                  {scooterUnits.length === 0 ? (
                    <p className={`py-2 text-xs ${subtleText}`}>
                      {t('directionBroadcastNoScootersLoaded')}
                    </p>
                  ) : (
                    <div
                      className={`max-h-52 sm:max-h-60 overflow-y-auto rounded-xl border divide-y ${dividerClass} ${
                        isDark ? 'bg-[#07111f]/60' : 'bg-slate-50/70'
                      }`}
                    >
                      {scooterUnits.map((u) => {
                        const checked = selectedUserIds.includes(u.userId);
                        return (
                          <button
                            key={u.userId}
                            type="button"
                            onClick={() => toggleScooter(u.userId)}
                            className={`flex min-h-[48px] w-full items-center justify-between gap-2 px-3 py-2 text-start text-xs cursor-pointer ${
                              checked
                                ? isDark
                                  ? 'bg-[#0b3a8f]/28 text-white'
                                  : 'bg-[#0b3a8f]/10 text-[#0b3a8f]'
                                : isDark
                                  ? 'text-slate-200 hover:bg-white/[0.05]'
                                  : 'text-slate-800 hover:bg-white'
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              <ScooterLogo size="xs" shape="circle" />
                              <div className="min-w-0">
                                <div className="truncate font-semibold">{u.fullName}</div>
                                <div className={`truncate text-[11px] ${subtleText}`}>
                                  {u.sectionName || u.username}
                                </div>
                              </div>
                            </div>
                            {checked ? (
                              <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : null}
            </div>

            {formError ? (
              <p role="alert" className={`break-words text-xs font-medium ${isDark ? 'text-red-300' : 'text-red-700'}`}>
                {formError}
              </p>
            ) : null}

            {feedbackOk ? (
              <p
                role="status"
                aria-live="polite"
                className={`inline-flex items-center gap-1.5 text-xs font-medium ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="break-words">{feedbackOk}</span>
              </p>
            ) : null}

            <button
              type="submit"
              disabled={!online || sending}
              className="inline-flex min-h-[48px] w-full min-w-0 items-center justify-center gap-2 rounded-xl bg-[#0b3a8f] px-4 text-center text-sm font-semibold text-white transition-colors motion-reduce:transition-none hover:bg-[#134cb5] disabled:opacity-45 cursor-pointer"
            >
              <Send className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{t('directionBroadcastPrepareSend')}</span>
            </button>
          </form>
        </section>

        {/* Broadcasts History */}
        <section
          className={`${cardClass} w-full min-w-0 max-w-full overflow-hidden lg:col-span-7 ${
            mobilePane === 'history' ? 'block' : 'hidden lg:block'
          }`}
        >
          <div className={`flex min-w-0 flex-col gap-2.5 border-b px-3.5 py-3.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-5 ${dividerClass}`}>
            <h3 className={`min-w-0 text-sm font-bold ${primaryText}`}>
              {t('directionBroadcastHistoryTitle')}{' '}
              <span className={`font-medium tabular-nums ${subtleText}`}>
                ({filteredBroadcasts.length})
              </span>
            </h3>
            {broadcasts.length > 0 ? (
              <div
                role="group"
                aria-label={t('directionBroadcastHistoryTitle')}
                className={`flex min-w-0 max-w-full flex-wrap items-center gap-1 rounded-xl border p-1 ${
                  isDark ? 'border-white/10 bg-[#07111f]/70' : 'border-slate-200 bg-slate-50'
                }`}
              >
                {(
                  [
                    { id: 'all' as const, label: isAr ? 'الكل' : 'Tous', count: historyCounts.all },
                    { id: 'active' as const, label: t('directionBroadcastActive'), count: historyCounts.active },
                    { id: 'inactive' as const, label: t('directionBroadcastInactive'), count: historyCounts.inactive },
                    { id: 'expired' as const, label: t('directionBroadcastExpired'), count: historyCounts.expired },
                  ]
                ).map((opt) => {
                  const active = historyFilter === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setHistoryFilter(opt.id)}
                      aria-pressed={active}
                      className={`inline-flex min-h-[36px] whitespace-nowrap items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold transition-colors motion-reduce:transition-none cursor-pointer ${
                        active ? 'bg-[#0b3a8f] text-white' : mutedText
                      }`}
                    >
                      <span>{opt.label}</span>
                      <span className="tabular-nums opacity-80">{opt.count}</span>
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>

          {loading && broadcasts.length === 0 ? (
            <div className="space-y-3 p-4" aria-busy="true">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className={`h-24 rounded-xl animate-pulse motion-reduce:animate-none ${
                    isDark ? 'bg-white/5' : 'bg-slate-100'
                  }`}
                />
              ))}
            </div>
          ) : error && broadcasts.length === 0 ? (
            <div className="p-6 text-center space-y-3" role="alert">
              <p className={`text-sm font-medium ${isDark ? 'text-red-300' : 'text-red-700'}`}>
                {error}
              </p>
              <button
                type="button"
                onClick={() => void loadData()}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#0b3a8f] px-4 text-xs font-semibold text-white cursor-pointer"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                {t('directionRetry')}
              </button>
            </div>
          ) : broadcasts.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <Megaphone className={`mx-auto h-7 w-7 ${subtleText}`} aria-hidden="true" />
              <p className={`text-sm ${mutedText}`}>
                {t('directionBroadcastHistoryEmpty')}
              </p>
            </div>
          ) : filteredBroadcasts.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <p className={`text-sm ${mutedText}`}>
                {isAr ? 'لا توجد رسائل مطابقة لهذا الفلتر.' : 'Aucune diffusion pour ce filtre.'}
              </p>
              <button
                type="button"
                onClick={() => setHistoryFilter('all')}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#0b3a8f] px-4 text-xs font-semibold text-white cursor-pointer"
              >
                {isAr ? 'عرض الكل' : 'Voir tout'}
              </button>
            </div>
          ) : (
            <ul className={`divide-y ${dividerClass}`}>
              {filteredBroadcasts.map((item) => {
                const pMeta = getPriorityMeta(item.priority);
                const PIcon = pMeta.Icon;
                const isExpired =
                  item.expiresAt !== null && Date.parse(item.expiresAt) <= nowMs;
                const summary = item.receiptSummary;
                const total = summary?.totalTargets ?? 0;
                const received = summary?.receivedCount ?? 0;
                const read = summary?.readCount ?? 0;
                const readPct = total > 0 ? Math.round((read / total) * 100) : 0;
                const isBusy = busyId === item.id;

                return (
                  <li key={item.id} style={CONTENT_VISIBILITY_ITEM_STYLE} className="min-w-0 p-3.5 sm:px-5 space-y-3">
                    <div className="flex min-w-0 items-start justify-between gap-2.5">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <PIcon
                            className={`h-4 w-4 shrink-0 ${pMeta.color}`}
                            aria-hidden="true"
                          />
                          <h4 className={`min-w-0 break-words text-sm font-bold ${primaryText}`}>
                            {item.title}
                          </h4>
                          <span className={`text-[11px] font-semibold ${pMeta.color}`}>
                            · {pMeta.label}
                          </span>
                        </div>
                        <p className={`break-words text-xs leading-relaxed ${mutedText}`}>
                          {item.message}
                        </p>
                        <p className={`break-words text-[11px] tabular-nums ${subtleText}`}>
                          {formatTargetLabel(item)} · {formatDateTime(item.createdAt)}
                          {item.expiresAt
                            ? ` · ${t('directionBroadcastExpiresAt')} ${formatDateTime(item.expiresAt)}`
                            : ''}
                        </p>
                      </div>

                      <span
                        className={`whitespace-nowrap shrink-0 text-[11px] font-semibold ${
                          isExpired
                            ? subtleText
                            : item.active
                              ? isDark
                                ? 'text-emerald-300'
                                : 'text-emerald-700'
                              : isDark
                                ? 'text-amber-300'
                                : 'text-amber-700'
                        }`}
                      >
                        {isExpired
                          ? t('directionBroadcastExpired')
                          : item.active
                            ? t('directionBroadcastActive')
                            : t('directionBroadcastInactive')}
                      </span>
                    </div>

                    {/* Receipt progress strip */}
                    {summary ? (
                      <div className="space-y-1.5">
                        <div className={`flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums ${mutedText}`}>
                          <span className="inline-flex items-center gap-3">
                            <span className="inline-flex items-center gap-1">
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              {t('directionBroadcastReceived')} {received}/{total}
                            </span>
                            <span className={`inline-flex items-center gap-1 font-semibold ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                              <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                              {t('directionBroadcastRead')} {read}/{total}
                            </span>
                          </span>
                          <span className={`text-[11px] ${subtleText}`}>{readPct}%</span>
                        </div>
                        <div
                          className={`h-1.5 w-full overflow-hidden rounded-full ${
                            isDark ? 'bg-white/10' : 'bg-slate-200'
                          }`}
                        >
                          <div
                            style={{ width: `${readPct}%` }}
                            className={`h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none ${
                              isDark ? 'bg-emerald-400' : 'bg-emerald-600'
                            }`}
                          />
                        </div>
                      </div>
                    ) : null}

                    {/* Actions */}
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() => void openReceipts(item)}
                        className={`inline-flex min-h-[44px] whitespace-nowrap shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold cursor-pointer ${
                          isDark
                            ? 'border-white/12 bg-white/[0.04] text-slate-200 hover:bg-white/10'
                            : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                        }`}
                      >
                        <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        {t('directionBroadcastViewReceipts')}
                      </button>

                      <button
                        type="button"
                        disabled={!online || isBusy}
                        onClick={() => void handleToggleActive(item)}
                        className={`inline-flex min-h-[44px] whitespace-nowrap shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold disabled:opacity-45 cursor-pointer ${
                          isDark
                            ? 'border-white/12 bg-white/[0.04] text-slate-200 hover:bg-white/10'
                            : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                        }`}
                      >
                        {item.active ? (
                          <PauseCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        ) : (
                          <PlayCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        )}
                        {item.active
                          ? t('directionBroadcastDeactivate')
                          : t('directionBroadcastActivate')}
                      </button>

                      {confirmDeleteId === item.id ? (
                        <div className="inline-flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            disabled={!online || isBusy}
                            onClick={() => void handleDelete(item.id)}
                            className="inline-flex min-h-[44px] whitespace-nowrap shrink-0 items-center gap-1 rounded-xl bg-red-600 px-3 text-xs font-semibold text-white cursor-pointer"
                          >
                            {t('directionBroadcastDeleteConfirm')}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className={`inline-flex min-h-[44px] whitespace-nowrap shrink-0 items-center rounded-xl px-2.5 text-xs font-semibold cursor-pointer ${mutedText}`}
                          >
                            {t('directionBroadcastCancel')}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={!online || isBusy}
                          onClick={() => setConfirmDeleteId(item.id)}
                          className={`inline-flex min-h-[44px] whitespace-nowrap shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold disabled:opacity-45 cursor-pointer ${
                            isDark
                              ? 'border-red-400/25 bg-red-500/10 text-red-300 hover:bg-red-500/20'
                              : 'border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                          }`}
                        >
                          <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          {t('directionBroadcastDelete')}
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* Confirmation Dialog Before Sending */}
      {confirmOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="dir-bc-confirm-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !sending) setConfirmOpen(false);
          }}
          className="fixed inset-0 z-[700] flex items-end justify-center bg-slate-950/70 sm:items-center sm:p-4 backdrop-blur-sm"
        >
          <div
            className={`w-full max-w-md rounded-t-3xl border px-5 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))] space-y-4 sm:rounded-2xl sm:p-5 ${
              isDark
                ? 'border-white/15 bg-[#0b192d] text-slate-50 shadow-2xl'
                : 'border-slate-200 bg-white text-slate-950 shadow-2xl'
            }`}
          >
            <span
              className={`mx-auto block h-1 w-10 rounded-full sm:hidden ${
                isDark ? 'bg-white/25' : 'bg-slate-300'
              }`}
              aria-hidden="true"
            />
            <div className="space-y-1">
              <h3 id="dir-bc-confirm-title" className="text-base font-bold">
                {t('directionBroadcastConfirmTitle')}
              </h3>
              <p className={`text-xs ${mutedText}`}>
                {t('directionBroadcastConfirmBody')}
              </p>
            </div>

            <div className={`space-y-2 border-y py-3 text-xs ${dividerClass}`}>
              <p className={`break-words font-bold ${primaryText}`}>{title.trim()}</p>
              <p className={`break-words leading-relaxed ${mutedText}`}>{message.trim()}</p>
              <p className={`break-words tabular-nums ${subtleText}`}>
                {getPriorityMeta(priority).label} · {targetSummaryText}
                {estimatedRecipients !== null ? ` (${estimatedRecipients})` : ''}
              </p>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                disabled={sending}
                onClick={() => setConfirmOpen(false)}
                className={`min-h-[48px] min-w-0 flex-1 rounded-xl border px-3 text-sm font-semibold leading-tight cursor-pointer ${
                  isDark
                    ? 'border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {t('directionBroadcastCancel')}
              </button>
              <button
                type="button"
                disabled={sending}
                onClick={() => void handleConfirmSend()}
                className="inline-flex min-h-[48px] min-w-0 flex-1 items-center justify-center gap-2 rounded-xl bg-[#0b3a8f] px-3 text-sm font-semibold leading-tight text-white hover:bg-[#134cb5] disabled:opacity-50 cursor-pointer"
              >
                <Send className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {sending
                    ? t('directionBroadcastSending')
                    : t('directionBroadcastConfirmSend')}
                </span>
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Receipts Drawer / Modal */}
      {receiptsFor ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="dir-bc-receipts-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setReceiptsFor(null);
          }}
          className="fixed inset-0 z-[700] flex items-end justify-center bg-slate-950/70 sm:items-center sm:p-4 backdrop-blur-sm"
        >
          <div
            className={`flex max-h-[85dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border sm:rounded-2xl ${
              isDark
                ? 'border-white/15 bg-[#0b192d] text-slate-50 shadow-2xl'
                : 'border-slate-200 bg-white text-slate-950 shadow-2xl'
            }`}
          >
            <span
              className={`mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full sm:hidden ${
                isDark ? 'bg-white/25' : 'bg-slate-300'
              }`}
              aria-hidden="true"
            />
            <div className={`flex items-start justify-between gap-3 border-b p-4 ${dividerClass}`}>
              <div className="min-w-0 space-y-0.5">
                <h3 id="dir-bc-receipts-title" className="text-sm font-bold">
                  {t('directionBroadcastReceiptsTitle')}
                </h3>
                <p className={`truncate text-xs ${mutedText}`}>{receiptsFor.title}</p>
                {receiptsSummary ? (
                  <p className={`text-[11px] tabular-nums ${subtleText}`}>
                    {t('directionBroadcastReceived')} {receiptsSummary.receivedCount}/{receiptsSummary.totalTargets}
                    {' · '}
                    {t('directionBroadcastRead')} {receiptsSummary.readCount}/{receiptsSummary.totalTargets}
                  </p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => setReceiptsFor(null)}
                aria-label={t('directionBroadcastClose')}
                className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl cursor-pointer ${
                  isDark ? 'hover:bg-white/10 text-slate-300' : 'hover:bg-slate-100 text-slate-600'
                }`}
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
              {receiptsLoading ? (
                <p className={`p-6 text-center text-xs ${subtleText}`}>
                  {t('directionBroadcastReceiptsLoading')}
                </p>
              ) : receiptsError ? (
                <p className={`p-6 text-center text-xs ${isDark ? 'text-red-300' : 'text-red-700'}`}>
                  {receiptsError}
                </p>
              ) : receiptsList.length === 0 ? (
                <p className={`p-6 text-center text-xs ${subtleText}`}>
                  {t('directionBroadcastReceiptsEmpty')}
                </p>
              ) : (
                <ul className={`divide-y ${dividerClass}`}>
                  {receiptsList.map((r) => {
                    const statusLabel = r.readAt
                      ? t('directionBroadcastRead')
                      : r.receivedAt
                        ? t('directionBroadcastReceived')
                        : t('directionBroadcastPending');
                    const statusColor = r.readAt
                      ? isDark
                        ? 'text-emerald-300'
                        : 'text-emerald-700'
                      : r.receivedAt
                        ? isDark
                          ? 'text-[#7aa7ff]'
                          : 'text-[#0b3a8f]'
                        : subtleText;
                    return (
                      <li
                        key={r.userId}
                        className="flex items-center justify-between gap-3 px-4 py-3"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <ScooterLogo size="xs" shape="circle" />
                          <div className="min-w-0">
                            <p className={`truncate text-xs font-semibold ${primaryText}`}>
                              {r.fullName}
                            </p>
                            <p className={`truncate text-[11px] tabular-nums ${subtleText}`}>
                              {r.sectionName || r.username}
                              {r.readAt
                                ? ` · ${formatDateTime(r.readAt)}`
                                : r.receivedAt
                                  ? ` · ${formatDateTime(r.receivedAt)}`
                                  : ''}
                            </p>
                          </div>
                        </div>
                        <span className={`inline-flex shrink-0 items-center gap-1 text-xs font-semibold ${statusColor}`}>
                          {r.readAt ? (
                            <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : r.receivedAt ? (
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          {statusLabel}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
});
