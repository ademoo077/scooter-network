export type WeekId = string;

export type AnomalyStatus = 'untreated' | 'in_progress' | 'treated';
export type AnomalyPriority = 'critique' | 'haute' | 'normale';
export type UserRole = 'admin' | 'chef_section' | 'scooter';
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

export type SocialPlatform = 'facebook' | 'instagram' | 'tiktok' | 'x' | 'autre';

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

export interface AnomalyGroupMeta {
  ordre: number;
  labelFr: string;
  labelAr: string;
  active?: boolean;
}

export interface AnomalySubTypeMeta {
  ordre: number;
  labelFr?: string;
  labelAr: string;
  active?: boolean;
}

export interface AnomalyDomainMeta {
  ordre: number;
  groupeOrdre: number;
  labelFr?: string;
  domaineAr: string;
  macroType: AnomalyTypeId;
  suggestedEpic: EpicCode;
  priority?: AnomalyPriority;
  active?: boolean;
  types: AnomalySubTypeMeta[];
}

export interface TaxonomyEpic {
  code: string;
  displayCode: string;
  label: string;
  fullName: string;
  allowedCirconscriptions: CirconscriptionId[] | 'all';
  active?: boolean;
}

export interface TaxonomyData {
  groups: AnomalyGroupMeta[];
  domains: AnomalyDomainMeta[];
  epics: TaxonomyEpic[];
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
}

export interface EffectiveScope {
  all: boolean;
  circonscriptions: CirconscriptionId[];
  communes: string[];
}

export interface UserRecord {
  id: number;
  username: string;
  fullName: string;
  role: UserRole;
  sectionId: number | null;
  sectionName?: string | null;
  sectionNameAr?: string | null;
  phone?: string | null;
  mustChangePassword: boolean;
  active: boolean;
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

export interface AppSettings {
  validationRequired: boolean;
  overdueDaysCritique: number;
  overdueDaysHaute: number;
  overdueDaysNormale: number;
  maxPhotoMb: number;
  minPasswordLength: number;
  sessionHours: number;
  scooterCanCreateAnomaly: boolean;
  scooterCanQualifyInterception: boolean;
  scooterCanEditLocation: boolean;
  requireBeforePhoto: boolean;
  requireAfterPhoto: boolean;
  requireGpsOnTreatment: boolean;
  allowOfflineQueue: boolean;
  telemetryEnabled: boolean;
  telemetryIntervalSec: number;
  lowBatteryAlertPct: number;
  maxSpeedAlertKmh: number;
  defaultScooterSort: 'priority' | 'nearest';
  mobileShowMapTab?: boolean;
  mobileShowPerimeterTab?: boolean;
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
  updatedAt?: string;
}

export interface CreateAnomalyPayload {
  week: WeekId;
  circonscription: CirconscriptionId;
  commune: string;
  type: AnomalyTypeId;
  groupeOrdre?: number;
  domaineOrdre?: number;
  domaineAr?: string;
  subTypeOrdre?: number;
  subTypeAr?: string;
  priority: AnomalyPriority;
  epic: EpicCode;
  status: AnomalyStatus;
  reportedAt?: string;
  location: string;
  notes?: string;
  coordinates?: { lat: number; lng: number };
  placeId?: string;
  origin: AnomalyOrigin;
  reportNature?: ReportNature;
  sourcePageId?: string;
  sourcePlatform?: SocialPlatform;
  sourceUrl?: string;
  photoBefore?: string;
  confirmDuplicate?: boolean;
}

export type FleetBroadcastPriority = 'urgent' | 'normal' | 'info';
export type FleetBroadcastTargetType = 'all' | 'section' | 'circonscription';

export interface FleetBroadcastRecord {
  id: number;
  title: string;
  message: string;
  priority: FleetBroadcastPriority;
  targetType: FleetBroadcastTargetType;
  targetSectionId: number | null;
  targetSectionName?: string | null;
  targetCirconscription: CirconscriptionId | null;
  active: boolean;
  expiresAt: string | null;
  createdAt: string;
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

export type TelemetryConnectionState = 'online' | 'charging' | 'idle' | 'offline';
export type TelemetrySignalQuality = 'good' | 'fair' | 'poor' | 'none';
export type TelemetryGpsStatus = 'granted' | 'prompt' | 'denied' | 'unavailable' | 'unknown';

export interface MobileChecklistSubmission {
  submissionDate: string;
  checkedIds: string[];
  requiredCount: number;
  checkedRequiredCount: number;
  allRequiredOk: boolean;
  appVersion: string | null;
  submittedAt: string;
}

export interface MobileApkInfo {
  available: boolean;
  filename?: string;
  sizeBytes?: number;
  updatedAt?: string;
  downloadUrl: string;
}

