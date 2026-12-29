import type {
  AppSettings,
  QualifyAllowedRoles,
  UserRole,
} from '../types/anomaly';

export const ALL_USER_ROLES: UserRole[] = [
  'admin',
  'chef_section',
  'intercepteur_reseaux',
  'responsable_general',
  'responsable_ca',
  'scooter',
];

export const DEFAULT_QUALIFY_ALLOWED_ROLES: QualifyAllowedRoles = {
  admin: true,
  chef_section: true,
  intercepteur_reseaux: true,
  responsable_general: false,
  responsable_ca: false,
  scooter: false,
};

export const QUALIFY_ROLE_LABELS: Record<
  UserRole,
  { fr: string; ar: string; descFr: string; descAr: string }
> = {
  admin: {
    fr: 'Administrateur',
    ar: 'المشرف (Admin)',
    descFr: 'Accès Wilaya complète pour capter toute interception.',
    descAr: 'صلاحية كاملة لرصد كل الاعتراضات عبر الولاية.',
  },
  chef_section: {
    fr: 'Chef de section',
    ar: 'رئيس القسم',
    descFr: 'Peut capter les interceptions de ses communes affectées.',
    descAr: 'يمكنه رصد الاعتراضات داخل بلديات اختصاصه.',
  },
  intercepteur_reseaux: {
    fr: 'Intercepteur réseaux',
    ar: 'مرصِد الشبكات',
    descFr: 'Peut qualifier ses interceptions en signalement avec photo AVANT + GPS.',
    descAr: 'يمكنه تحويل الاعتراض إلى تبليغ بصورة قبل وموقع GPS.',
  },
  responsable_general: {
    fr: 'Responsable général (Direction)',
    ar: 'المسؤول العام (الإدارة)',
    descFr: 'Autorise la Direction à qualifier directement une interception.',
    descAr: 'يسمح للإدارة بتحويل الاعتراض مباشرة إلى تبليغ.',
  },
  responsable_ca: {
    fr: 'Responsable CA',
    ar: 'مسؤول المقاطعة الإدارية',
    descFr: 'Permet au compte CA de capter les interceptions de sa circonscription.',
    descAr: 'يسمح للمقاطعة الإدارية برصد اعتراضات إقليمها.',
  },
  scooter: {
    fr: 'Inspecteur scooter',
    ar: 'مفتش الدراجة',
    descFr: 'Désactivé par défaut : les scooters ne voient plus et ne captent plus les interceptions.',
    descAr: 'معطّل افتراضياً: الدراجات لا ترى ولا ترصد الاعتراضات.',
  },
};

export function normalizeQualifyAllowedRoles(
  settings?: Partial<Pick<AppSettings, 'qualifyAllowedRoles' | 'scooterCanQualifyInterception'>> | null
): QualifyAllowedRoles {
  const raw = settings?.qualifyAllowedRoles;
  if (raw && typeof raw === 'object') {
    return {
      admin: typeof raw.admin === 'boolean' ? raw.admin : DEFAULT_QUALIFY_ALLOWED_ROLES.admin,
      chef_section:
        typeof raw.chef_section === 'boolean'
          ? raw.chef_section
          : DEFAULT_QUALIFY_ALLOWED_ROLES.chef_section,
      intercepteur_reseaux:
        typeof raw.intercepteur_reseaux === 'boolean'
          ? raw.intercepteur_reseaux
          : DEFAULT_QUALIFY_ALLOWED_ROLES.intercepteur_reseaux,
      responsable_general:
        typeof raw.responsable_general === 'boolean'
          ? raw.responsable_general
          : DEFAULT_QUALIFY_ALLOWED_ROLES.responsable_general,
      responsable_ca:
        typeof raw.responsable_ca === 'boolean'
          ? raw.responsable_ca
          : DEFAULT_QUALIFY_ALLOWED_ROLES.responsable_ca,
      scooter:
        typeof raw.scooter === 'boolean'
          ? raw.scooter
          : Boolean(settings?.scooterCanQualifyInterception ?? DEFAULT_QUALIFY_ALLOWED_ROLES.scooter),
    };
  }
  return {
    ...DEFAULT_QUALIFY_ALLOWED_ROLES,
    scooter: false,
  };
}

export function isInterceptionModuleEnabled(
  settings?: Partial<Pick<AppSettings, 'interceptionModuleEnabled'>> | null
): boolean {
  return settings?.interceptionModuleEnabled === true;
}

export function shouldHideInterceptionForRole(
  role: UserRole | null | undefined,
  settings?: Partial<Pick<AppSettings, 'interceptionModuleEnabled'>> | null
): boolean {
  if (role === 'admin') return false;
  return !isInterceptionModuleEnabled(settings);
}

export function canRoleQualifyInterception(
  role: UserRole | null | undefined,
  settings?: Partial<Pick<AppSettings, 'interceptionModuleEnabled' | 'qualifyAllowedRoles' | 'scooterCanQualifyInterception'>> | null
): boolean {
  if (!role) return false;
  if (!isInterceptionModuleEnabled(settings)) return false;
  const matrix = normalizeQualifyAllowedRoles(settings);
  return Boolean(matrix[role]);
}

export function isScooterInterceptionHidden(
  settings?: Partial<Pick<AppSettings, 'interceptionModuleEnabled' | 'qualifyAllowedRoles' | 'scooterCanQualifyInterception'>> | null
): boolean {
  return !isInterceptionModuleEnabled(settings) || !canRoleQualifyInterception('scooter', settings);
}

/**
 * Validates that a video/source URL uses strictly http: or https: and is well-formed.
 */
export function isValidHttpUrl(raw: string | null | undefined): boolean {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2000) return false;
  try {
    const parsed = new URL(trimmed);
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      Boolean(parsed.hostname)
    );
  } catch {
    return false;
  }
}
