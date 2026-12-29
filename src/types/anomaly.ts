export type WeekId = string;

export type AnomalyStatus = 'untreated' | 'in_progress' | 'treated';

export type AnomalyPriority = 'critique' | 'haute' | 'normale';

export type UserRole =
  | 'admin'
  | 'chef_section'
  | 'scooter'
  | 'responsable_general'
  | 'intercepteur_reseaux'
  | 'responsable_ca';

export type ValidationStatus = 'en_attente' | 'valide' | 'rejete' | 'na';

export type AnomalyOrigin = 'terrain' | 'reseaux_sociaux';
export type ReportNature = 'signalement' | 'interception';

export type CirconscriptionId =
  | 'sidi_mhamed'
  | 'bab_el_oued'
  | 'bouzareah'
  | 'bir_mourad_rais'
  | 'el_harrach'
  | 'hussein_dey'
  | 'draria'
  | 'birtouta'
  | 'zeralda'
  | 'sidi_abdallah'
  | 'cheraga'
  | 'baraki'
  | 'dar_el_beida'
  | 'rouiba';

export type AnomalyTypeId =
  | 'dechets_menagers'
  | 'decharge_sauvage'
  | 'regards_assainissement'
  | 'gravats_construction'
  | 'fuite_eaux_usees';

export type EpicCode =
  | 'ASROUT'
  | 'EDEVAL'
  | 'NETCOM'
  | 'EXTRANET'
  | 'EMCU'
  | 'EGCTU'
  | 'ERMA'
  | 'HUPE'
  | 'DRE_SEAAL'
  | 'DTP'
  | 'COMMUNES'
  | 'GESTIMMO'
  | 'OPGI'
  | 'DEPTIC';

export interface CommuneMeta {
  nameFr: string;
  nameAr: string;
}

export interface CirconscriptionMeta {
  id: CirconscriptionId;
  label: string;
  labelAr: string;
  shortLabel: string;
  communes: string[];
  communeDetails: CommuneMeta[];
}

export interface AnomalyTypeMeta {
  id: AnomalyTypeId;
  labelAr: string;
  shortLabelAr: string;
  labelFr: string;
  color: string;
}

export interface AnomalyGroupMeta {
  ordre: number;
  labelFr: string;
  labelAr: string;
}

export interface AnomalySubTypeMeta {
  ordre: number;
  labelFr?: string;
  labelAr: string;
}

export interface AnomalyDomainMeta {
  ordre: number;
  groupeOrdre: number;
  labelFr?: string;
  domaineAr: string;
  macroType: AnomalyTypeId;
  suggestedEpic: EpicCode;
  priority?: AnomalyPriority;
  types: AnomalySubTypeMeta[];
}

export interface EpicMeta {
  code: EpicCode;
  displayCode: string;
  label: string;
  fullName: string;
  missionsAr: string[];
  missionsFr: string[];
  scopeAr: string;
  scopeFr: string;
  allowedCirconscriptions: CirconscriptionId[] | 'all';
  noteScope?: string;
}

export interface WeekMeta {
  id: WeekId;
  label: string;
  periodLabel: string;
  shortPeriodLabel?: string;
  startDate?: string;
  endDate?: string;
  isCurrent?: boolean;
  consolidatedDate: string;
  previousWeekId: WeekId | null;
  previousWeekLabel: string | null;
}

export type SocialPlatform =
  | 'facebook'
  | 'instagram'
  | 'tiktok'
  | 'x'
  | 'autre';

export interface SocialPageRecord {
  id: string;
  name: string;
  handle?: string;
  platform: SocialPlatform;
  pageUrl: string;
  circonscription: CirconscriptionId | '';
  commune: string;
  focus?: string;
  active: boolean;
  createdAt: string;
  reportedCount?: number;
  treatedCount?: number;
  untreatedCount?: number;
  interceptionCount?: number;
  convertedCount?: number;
  weekReportedCount?: number;
  weekTreatedCount?: number;
  weekUntreatedCount?: number;
}

export interface PhotoRecord {
  id: number;
  anomalyId: string;
  kind: 'avant' | 'apres';
  mime: string;
  size: number;
  takenAt?: string | null;
  exifLat?: number | null;
  exifLng?: number | null;
  uploadedBy?: number | null;
  uploadedAt: string;
  url: string;
}

export interface AnomalyEventRecord {
  id: number;
  anomalyId: string;
  userId?: number | null;
  userName?: string | null;
  userRole?: UserRole | null;
  event: string;
  fromValue?: string | null;
  toValue?: string | null;
  comment?: string | null;
  createdAt: string;
}

export interface TreatmentHistoryItem {
  id: number;
  anomalyId: string;
  reference: string;
  circonscription: CirconscriptionId;
  commune: string;
  location: string;
  domaineAr?: string | null;
  subTypeAr?: string | null;
  epic: EpicCode;
  status: AnomalyStatus;
  reportNature?: ReportNature;
  userId?: number | null;
  userName?: string | null;
  userRole?: UserRole | null;
  event: string;
  fromValue?: string | null;
  toValue?: string | null;
  comment?: string | null;
  createdAt: string;
}

export interface AssignmentRecord {
  id: number;
  userId: number;
  circonscriptionId: CirconscriptionId;
  commune: string;
  isPrimary: boolean;
  activeFrom: string;
  activeTo: string | null;
  assignedBy?: number | null;
  assignedByName?: string | null;
  reason?: string | null;
}

export interface UserRecord {
  id: number;
  username: string;
  fullName: string;
  role: UserRole;
  sectionId: number | null;
  sectionName?: string | null;
  sectionNameAr?: string | null;
  circonscriptionId?: CirconscriptionId | null;
  phone?: string | null;
  mustChangePassword: boolean;
  active: boolean;
  lastLoginAt?: string | null;
  createdAt: string;
  updatedAt: string;
  activeAssignments?: AssignmentRecord[];
  openAssignedCount?: number;
  treatedCount?: number;
}

export type CaPermissionKey =
  | 'canTreat'
  | 'canRegistry'
  | 'canExport'
  | 'canBulkExport'
  | 'canPrintPdf'
  | 'canSynthesis'
  | 'canAiSynthesis'
  | 'canCustomizeSynthesis'
  | 'canSocialPages'
  | 'canMap'
  | 'canViewHistory';

export interface CaPermissions {
  canTreat: boolean;
  canRegistry: boolean;
  canExport: boolean;
  canBulkExport: boolean;
  canPrintPdf: boolean;
  canSynthesis: boolean;
  canAiSynthesis: boolean;
  canCustomizeSynthesis: boolean;
  canSocialPages: boolean;
  canMap: boolean;
  canViewHistory: boolean;
}

export interface CaPermissionOverrides {
  canTreat: boolean | null;
  canRegistry: boolean | null;
  canExport: boolean | null;
  canBulkExport: boolean | null;
  canPrintPdf: boolean | null;
  canSynthesis: boolean | null;
  canAiSynthesis: boolean | null;
  canCustomizeSynthesis: boolean | null;
  canSocialPages: boolean | null;
  canMap: boolean | null;
  canViewHistory: boolean | null;
}

export interface SectionRecord {
  id: number;
  name: string;
  nameAr: string;
  chefUserId: number | null;
  chefName?: string | null;
  chefUsername?: string | null;
  createdAt: string;
  scooterCount?: number;
  openCount?: number;
}

export interface AssignmentProposalRecord {
  id: number;
  sectionId: number;
  sectionName?: string;
  userId: number;
  userName?: string;
  proposedBy: number;
  proposedByName?: string;
  status: 'pending' | 'approved' | 'rejected';
  communes: { circonscriptionId: CirconscriptionId; commune: string }[];
  reason: string;
  adminNote?: string | null;
  createdAt: string;
  resolvedAt?: string | null;
}

export interface AuditLogRecord {
  id: number;
  userId?: number | null;
  username?: string | null;
  fullName?: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  details: Record<string, unknown>;
  ip?: string | null;
  createdAt: string;
}

export interface MobileCustomAction {
  id: string;
  label: string;
  labelAr?: string;
  kind: 'tel' | 'url' | 'note';
  value: string;
  enabled: boolean;
}

export interface MobileChecklistItem {
  id: string;
  label: string;
  labelAr?: string;
  required: boolean;
  enabled: boolean;
}

export interface GpsBoundsConfig {
  north: number;
  south: number;
  west: number;
  east: number;
}

export type QualifyAllowedRoles = Record<UserRole, boolean>;

export interface AppSettings {
  validationRequired: boolean;
  overdueDaysCritique: number;
  overdueDaysHaute: number;
  overdueDaysNormale: number;
  maxPhotoMb: number;
  minPasswordLength: number;
  sessionHours: number;
  scooterCanCreateAnomaly: boolean;
  interceptionModuleEnabled?: boolean;
  scooterCanQualifyInterception: boolean;
  scooterCanEditLocation: boolean;
  scooterCanAddSocialPage?: boolean;
  scooterRequireVideoLink?: boolean;
  scooterRequireGpsOnCreate?: boolean;
  qualifyAllowedRoles?: QualifyAllowedRoles;
  requireBeforePhoto: boolean;
  requireAfterPhoto: boolean;
  requireGpsOnTreatment: boolean;
  gpsBounds?: GpsBoundsConfig;
  enforceGpsBounds?: boolean;
  allowOfflineQueue: boolean;
  telemetryEnabled: boolean;
  telemetryIntervalSec: number;
  lowBatteryAlertPct: number;
  maxSpeedAlertKmh: number;
  defaultScooterSort: 'priority' | 'nearest';
  // Remote Mobile App Control
  mobileShowMapTab?: boolean;
  mobileShowPerimeterTab?: boolean;
  mobileShowPagesTab?: boolean;
  mobileShowHistoryTab?: boolean;
  mobileShowGuideButton?: boolean;
  mobileShowBroadcastsBanner?: boolean;
  mobileEnableBiometrics?: boolean;
  mobileEnableVoiceNotes?: boolean;
  mobileEnableQuickPresets?: boolean;
  mobileEnableXlModeToggle?: boolean;
  mobileAppTitle?: string;
  mobileWelcomeBanner?: string;
  mobileMaintenanceMode?: boolean;
  mobileMaintenanceMessage?: string;
  mobileMinAppVersion?: string;
  mobileCustomActions?: MobileCustomAction[];
  mobileChecklistItems?: MobileChecklistItem[];
  // CA global default permissions (all enabled by default)
  caDefaultPermissions?: CaPermissions;
  // Login & First-run setup page control
  loginPageConfig?: LoginPageConfig;
}

export type LoginPageHeroPreset =
  | 'algiers_twilight'
  | 'algiers_day'
  | 'algiers_night'
  | 'gradient_only'
  | 'custom';

export type LoginPageBannerLevel = 'info' | 'warning' | 'urgent' | 'success';

export interface LoginPageStatCard {
  enabled: boolean;
  value: string;
  labelFr: string;
  labelAr: string;
}

export interface LoginPageConfig {
  // Header
  showHeader: boolean;
  showHeaderLogo: boolean;
  brandFr: string;
  brandAr: string;
  showPwaButton: boolean;
  showLangToggle: boolean;
  showThemeToggle: boolean;

  // Hero / Institutional panel
  showHeroPanel: boolean;
  heroPosition: 'start' | 'end';
  heroBackgroundPreset: LoginPageHeroPreset;
  heroCustomImageUrl: string;
  heroImageOpacity: number;
  showHeroEmblem: boolean;
  republicFr: string;
  republicAr: string;
  agencyFr: string;
  agencyAr: string;
  heroTitleFr: string;
  heroTitleAr: string;
  heroDescFr: string;
  heroDescAr: string;
  showStatsCards: boolean;
  stats: LoginPageStatCard[];
  showHeroCaption: boolean;
  heroCaptionFr: string;
  heroCaptionAr: string;

  // Auth card
  showTopAccentBar: boolean;
  showSecurityBadge: boolean;
  securityBadgeFr: string;
  securityBadgeAr: string;
  titleFr: string;
  titleAr: string;
  subtitleFr: string;
  subtitleAr: string;
  setupTitleFr: string;
  setupTitleAr: string;
  setupSubtitleFr: string;
  setupSubtitleAr: string;
  submitLabelFr: string;
  submitLabelAr: string;
  setupSubmitLabelFr: string;
  setupSubmitLabelAr: string;
  showCapsLockWarning: boolean;
  showForgotPassword: boolean;
  forgotHintFr: string;
  forgotHintAr: string;
  showSecurityNote: boolean;
  securityNoteFr: string;
  securityNoteAr: string;
  showSupportContact: boolean;
  supportPhone: string;
  supportEmail: string;
  showSeedDemoCheckbox: boolean;

  // Announcement & Maintenance
  bannerEnabled: boolean;
  bannerLevel: LoginPageBannerLevel;
  bannerTitleFr: string;
  bannerTitleAr: string;
  bannerMessageFr: string;
  bannerMessageAr: string;
  maintenanceMode: boolean;
  maintenanceBlockNonAdmin: boolean;
  maintenanceMessageFr: string;
  maintenanceMessageAr: string;

  // Footer
  showFooter: boolean;
  footerTextFr: string;
  footerTextAr: string;
  showPrivacyLink: boolean;
  showTermsLink: boolean;
  showCookieLink: boolean;

  // Atmosphere & Layout
  showGlows: boolean;
  layoutDensity: 'comfortable' | 'compact';
  defaultColorScheme: 'system' | 'dark' | 'light';
}

export interface AnomalyRecord {
  id: string;
  reference: string;
  week: WeekId;
  circonscription: CirconscriptionId;
  commune: string;
  type: AnomalyTypeId;
  groupeOrdre?: number;
  domaineOrdre?: number;
  domaineAr?: string;
  subTypeOrdre?: number;
  subTypeAr?: string;
  priority?: AnomalyPriority;
  epic: EpicCode;
  status: AnomalyStatus;
  reportedAt: string;
  resolvedAt?: string;
  location: string;
  notes: string;
  coordinates?: {
    lat: number;
    lng: number;
  };
  placeId?: string;
  origin?: AnomalyOrigin;
  reportNature?: ReportNature;
  sourcePageId?: string;
  sourcePlatform?: SocialPlatform;
  sourceUrl?: string;
  photoBefore?: string;
  photoAfter?: string;
  photosAvant?: PhotoRecord[];
  photosApres?: PhotoRecord[];
  createdBy?: number | null;
  createdByName?: string | null;
  assignedTo?: number | null;
  assignedToName?: string | null;
  treatedBy?: number | null;
  treatedByName?: string | null;
  treatedByRole?: UserRole | null;
  validationStatus?: ValidationStatus;
  validatedBy?: number | null;
  validatedByName?: string | null;
  validationComment?: string | null;
  createdAt?: string;
  qualifiedAt?: string | null;
  updatedAt?: string;
}

export type CrossDimension =
  | 'circonscription'
  | 'commune'
  | 'epic'
  | 'domaine'
  | 'type';

export type CrossMetric = 'reported' | 'treated' | 'untreated' | 'rate';

export type ReportExportFormat = 'csv' | 'html' | 'json';

export type CircEpicChartType =
  | 'horizontal_bar'
  | 'vertical_bar'
  | 'grouped_bar'
  | 'rate_bar';

export type TypeChartType =
  | 'donut'
  | 'pie'
  | 'horizontal_bar'
  | 'vertical_bar'
  | 'rate_bar';

export type TableSortMode =
  | 'reported_desc'
  | 'reported_asc'
  | 'treated_desc'
  | 'rate_desc'
  | 'rate_asc'
  | 'alpha_asc';

export type ReportSectionKey =
  | 'circonscriptions'
  | 'communes'
  | 'types'
  | 'epics'
  | 'socialAndPhotos';

export type DateRangeMode = 'week' | 'custom_dates';

export type TypeBreakdownLevel = 'macro' | 'domain' | 'group' | 'subtype';

export type SectionDisplayLayout =
  | 'split'
  | 'stacked'
  | 'table_only'
  | 'chart_only';

export type ReportFontFamily = 'sans' | 'editorial' | 'mono';

export interface VisibleKpiKeys {
  total: boolean;
  treated: boolean;
  untreated: boolean;
  rate: boolean;
  social: boolean;
  photos: boolean;
  critical: boolean;
}

export interface ChartSelectionConfig {
  circonscriptions: CircEpicChartType;
  types: TypeChartType;
  epics: CircEpicChartType;
}

export interface ReportAppearanceConfig {
  accentColor: string;
  treatedColor: string;
  untreatedColor: string;
  sheetBgColor: string;
  cardBgColor: string;
  textColor: string;
  borderColor: string;
  eyebrowText: string;
  reportTitle: string;
  subtitleText: string;
  footerLeftText: string;
  density: 'comfortable' | 'compact';
  cornerStyle: 'rounded' | 'sharp';
  fontFamily: ReportFontFamily;
  fontScale: 'sm' | 'md' | 'lg';
  showWilayaLogo: boolean;
  showHeroBanner: boolean;
  showNarrativeSummary: boolean;
  showSectionNumbers: boolean;
  showDeltas: boolean;
  showTauxColumn: boolean;
  showUntreatedColumn: boolean;
  showProgressBars: boolean;
  hideZeroRows: boolean;
  maxRowsPerTable: number;
  showCharts: boolean;
  showHeaderBanner: boolean;
  showFooter: boolean;
  sectionTitles: Partial<Record<ReportSectionKey, string>>;
  sectionLayouts: Partial<Record<ReportSectionKey, SectionDisplayLayout>>;
  visibleKpis: VisibleKpiKeys;
  showCustomNote: boolean;
  customNoteTitle: string;
  customNoteBody: string;
  customNotePosition: 'top' | 'bottom';
  showSignatureBlock: boolean;
  signatureLeftLabel: string;
  signatureRightLabel: string;
}

export interface WeeklyAiSummaryResponse {
  headline: string;
  overview: string;
  achievements: string[];
  persistentHotspots: string[];
  recommendation: string;
  generatedAt: string;
}

export interface StatsConfigState {
  enabled: boolean;
  rowDimension: CrossDimension;
  colDimension: CrossDimension;
  metric: CrossMetric;
  maxRows: number;
  maxCols: number;
  showCrossTable: boolean;
  showCrossChart: boolean;
}

export interface SynthesisCustomConfig {
  enabled: boolean;
  customTitle: string;
  dateRangeMode: DateRangeMode;
  dateFrom: string;
  dateTo: string;
  weeks: WeekId[];
  circonscriptions: CirconscriptionId[];
  communes: string[];
  groupes: number[];
  domaines: number[];
  macroTypes: AnomalyTypeId[];
  typeBreakdownLevel: TypeBreakdownLevel;
  typesSectionOnlyDomaines: number[];
  epics: EpicCode[];
  priorities: AnomalyPriority[];
  statuses: AnomalyStatus[];
  socialFilter: 'all' | 'social_only' | 'direct_only';
  sourcePageIds: string[];
  tableSort: TableSortMode;
  sectionOrder: ReportSectionKey[];
  charts: ChartSelectionConfig;
  appearance: ReportAppearanceConfig;
  showSections: {
    kpis: boolean;
    circonscriptions: boolean;
    communes: boolean;
    types: boolean;
    epics: boolean;
    socialAndPhotos: boolean;
  };
  statsConfig: StatsConfigState;
}

export interface SynthesisPreset {
  id: string;
  name: string;
  description?: string;
  updatedAt: string;
  config: SynthesisCustomConfig;
}

export interface BreakdownRow<T extends string = string> {
  key: T;
  label: string;
  shortLabel?: string;
  subLabel?: string;
  color?: string;
  reported: number;
  treated: number;
  inProgress?: number;
  untreated: number;
  rate: number;
  share: number;
}

export type FilterDimension =
  | { kind: 'circonscription'; value: CirconscriptionId; title: string }
  | { kind: 'commune'; value: string; title: string }
  | { kind: 'type'; value: AnomalyTypeId; title: string }
  | { kind: 'domain'; value: number; title: string }
  | { kind: 'group'; value: number; title: string }
  | { kind: 'subtype'; value: string; title: string }
  | { kind: 'epic'; value: EpicCode; title: string }
  | { kind: 'status'; value: AnomalyStatus; title: string };

export type TelemetryConnectionState = 'online' | 'charging' | 'idle' | 'offline';
export type TelemetrySignalQuality = 'good' | 'fair' | 'poor' | 'none';
export type TelemetryGpsStatus =
  | 'granted'
  | 'prompt'
  | 'denied'
  | 'unavailable'
  | 'unknown';

export interface TelemetrySamplePoint {
  ts: string;
  batteryLevel: number | null;
  currentSpeedKmh: number;
  avgSpeedKmh: number;
}

export interface ScooterTelemetryUnit {
  userId: number;
  username: string;
  fullName: string;
  phone: string | null;
  sectionId: number | null;
  sectionName: string | null;
  active: boolean;
  circonscriptions: string[];
  communesCount: number;
  batteryLevel: number | null;
  isCharging: boolean;
  avgSpeedKmh: number;
  currentSpeedKmh: number;
  connectionState: TelemetryConnectionState;
  wsConnected: boolean;
  signalQuality: TelemetrySignalQuality;
  coordinates: { lat: number; lng: number } | null;
  gpsStatus?: TelemetryGpsStatus;
  gpsAccuracyM?: number | null;
  gpsUpdatedAt?: string | null;
  appVersion?: string | null;
  source: 'device' | 'fleet';
  lastSeenAt: string;
  updatedAt: string;
  history: TelemetrySamplePoint[];
}

export interface MobileChecklistSubmission {
  userId: number;
  username: string;
  fullName: string;
  sectionId: number | null;
  sectionName: string | null;
  submissionDate: string;
  checkedIds: string[];
  requiredCount: number;
  checkedRequiredCount: number;
  allRequiredOk: boolean;
  appVersion: string | null;
  submittedAt: string;
}

export interface ScooterTelemetrySummary {
  totalFleet: number;
  connectedCount: number;
  onlineCount: number;
  chargingCount: number;
  idleCount: number;
  offlineCount: number;
  avgBatteryLevel: number | null;
  avgSpeedKmh: number;
  lowBatteryCount: number;
}

export interface ScooterTelemetrySnapshot {
  generatedAt: string;
  units: ScooterTelemetryUnit[];
  summary: ScooterTelemetrySummary;
}

export type FleetBroadcastPriority = 'urgent' | 'normal' | 'info';
export type FleetBroadcastTargetType =
  | 'all'
  | 'section'
  | 'circonscription'
  | 'commune'
  | 'scooter';

export interface FleetBroadcastCommuneTarget {
  circonscriptionId: CirconscriptionId;
  commune: string;
}

export interface FleetBroadcastReceiptSummary {
  totalTargets: number;
  receivedCount: number;
  readCount: number;
}

export interface FleetBroadcastReceiptRecord {
  broadcastId: number;
  userId: number;
  username: string;
  fullName: string;
  sectionId: number | null;
  sectionName: string | null;
  receivedAt: string | null;
  readAt: string | null;
}

export interface FleetBroadcastRecord {
  id: number;
  title: string;
  message: string;
  priority: FleetBroadcastPriority;
  targetType: FleetBroadcastTargetType;
  targetSectionId: number | null;
  targetSectionName?: string | null;
  targetCirconscription: CirconscriptionId | null;
  targetCommunes?: FleetBroadcastCommuneTarget[];
  targetUserIds?: number[];
  active: boolean;
  expiresAt: string | null;
  createdBy: number | null;
  createdByName?: string | null;
  createdAt: string;
  receiptSummary?: FleetBroadcastReceiptSummary;
  myReceivedAt?: string | null;
  myReadAt?: string | null;
}

export interface DuplicateClusterRecord {
  clusterId: string;
  commune: string;
  circonscription: CirconscriptionId;
  type: AnomalyTypeId;
  maxDistanceMeters: number | null;
  daySpan: number;
  matchReason: 'gps_proximity' | 'location_similarity';
  suggestedPrimaryId: string;
  items: AnomalyRecord[];
}

export type NotificationSeverity = 'urgent' | 'warning' | 'info' | 'success';

export interface NotificationRecord {
  id: number;
  userId: number;
  kind: string;
  title: string;
  body: string;
  severity: NotificationSeverity;
  entityType: string | null;
  entityId: string | null;
  linkTab: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface ScooterGpsTrackPoint {
  id: number;
  lat: number;
  lng: number;
  speedKmh: number;
  accuracyM: number | null;
  batteryLevel: number | null;
  recordedAt: string;
}

export interface ScooterGpsTrackStats {
  totalDistanceKm: number;
  pointCount: number;
  maxSpeedKmh: number;
  avgSpeedKmh: number;
  durationMinutes: number;
  startedAt: string | null;
  endedAt: string | null;
}

export interface ScooterGpsTrackResponse {
  userId: number;
  scooterName: string;
  date: string;
  points: ScooterGpsTrackPoint[];
  stats: ScooterGpsTrackStats;
}

export interface RestoreBackupSummary {
  sections: number;
  users: number;
  anomalies: number;
  photos: number;
  gpsTracks: number;
  notifications: number;
  uploadedFiles: number;
}


