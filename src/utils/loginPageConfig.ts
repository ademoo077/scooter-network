import type { LoginPageConfig, LoginPageHeroPreset, LoginPageStatCard } from '../types/anomaly';

export const DEFAULT_LOGIN_PAGE_STATS: LoginPageStatCard[] = [
  { enabled: true, value: '', labelFr: '', labelAr: '' },
  { enabled: true, value: '', labelFr: '', labelAr: '' },
  { enabled: true, value: '', labelFr: '', labelAr: '' },
];

export const DEFAULT_LOGIN_PAGE_CONFIG: LoginPageConfig = {
  // Header
  showHeader: true,
  showHeaderLogo: true,
  brandFr: '',
  brandAr: '',
  showPwaButton: true,
  showLangToggle: true,
  showThemeToggle: true,

  // Hero / Institutional panel
  showHeroPanel: true,
  heroPosition: 'start',
  heroBackgroundPreset: 'algiers_twilight',
  heroCustomImageUrl: '',
  heroImageOpacity: 55,
  showHeroEmblem: true,
  republicFr: '',
  republicAr: '',
  agencyFr: '',
  agencyAr: '',
  heroTitleFr: '',
  heroTitleAr: '',
  heroDescFr: '',
  heroDescAr: '',
  showStatsCards: true,
  stats: DEFAULT_LOGIN_PAGE_STATS.map((s) => ({ ...s })),
  showHeroCaption: true,
  heroCaptionFr: '',
  heroCaptionAr: '',

  // Auth card
  showTopAccentBar: true,
  showSecurityBadge: true,
  securityBadgeFr: '',
  securityBadgeAr: '',
  titleFr: '',
  titleAr: '',
  subtitleFr: '',
  subtitleAr: '',
  setupTitleFr: '',
  setupTitleAr: '',
  setupSubtitleFr: '',
  setupSubtitleAr: '',
  submitLabelFr: '',
  submitLabelAr: '',
  setupSubmitLabelFr: '',
  setupSubmitLabelAr: '',
  showCapsLockWarning: true,
  showForgotPassword: true,
  forgotHintFr: '',
  forgotHintAr: '',
  showSecurityNote: true,
  securityNoteFr: '',
  securityNoteAr: '',
  showSupportContact: false,
  supportPhone: '',
  supportEmail: '',
  showSeedDemoCheckbox: true,

  // Announcement & Maintenance
  bannerEnabled: false,
  bannerLevel: 'info',
  bannerTitleFr: '',
  bannerTitleAr: '',
  bannerMessageFr: '',
  bannerMessageAr: '',
  maintenanceMode: false,
  maintenanceBlockNonAdmin: false,
  maintenanceMessageFr: '',
  maintenanceMessageAr: '',

  // Footer
  showFooter: true,
  footerTextFr: '',
  footerTextAr: '',
  showPrivacyLink: true,
  showTermsLink: true,
  showCookieLink: true,

  // Atmosphere & Layout
  showGlows: true,
  layoutDensity: 'comfortable',
  defaultColorScheme: 'system',
};

const VALID_PRESETS = new Set<LoginPageHeroPreset>([
  'algiers_twilight',
  'algiers_day',
  'algiers_night',
  'gradient_only',
  'custom',
]);

const VALID_BANNER_LEVELS = new Set(['info', 'warning', 'urgent', 'success']);

/**
 * Validates that a custom image URL is strictly http(s) or a safe root-relative path.
 * Blocks javascript:, data:, vbscript:, and protocol-relative // URLs.
 */
export function isSafeLoginImageUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return !/[\r\n<>"]/.test(trimmed);
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function asBool(val: unknown, fallback: boolean): boolean {
  return typeof val === 'boolean' ? val : fallback;
}

function asStr(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

export function normalizeLoginPageConfig(raw?: Partial<LoginPageConfig> | null): LoginPageConfig {
  const src = raw && typeof raw === 'object' ? raw : {};
  const opacityRaw =
    typeof src.heroImageOpacity === 'number' && Number.isFinite(src.heroImageOpacity)
      ? Math.round(src.heroImageOpacity)
      : DEFAULT_LOGIN_PAGE_CONFIG.heroImageOpacity;

  const rawStats = Array.isArray(src.stats) ? src.stats : DEFAULT_LOGIN_PAGE_STATS;
  const stats: LoginPageStatCard[] = [0, 1, 2].map((idx) => {
    const item = rawStats[idx];
    return {
      enabled: asBool(item?.enabled, true),
      value: asStr(item?.value, 24),
      labelFr: asStr(item?.labelFr, 48),
      labelAr: asStr(item?.labelAr, 48),
    };
  });

  const customUrl = asStr(src.heroCustomImageUrl, 400);
  const preset =
    src.heroBackgroundPreset && VALID_PRESETS.has(src.heroBackgroundPreset)
      ? src.heroBackgroundPreset
      : DEFAULT_LOGIN_PAGE_CONFIG.heroBackgroundPreset;

  const bannerLevel =
    src.bannerLevel && VALID_BANNER_LEVELS.has(src.bannerLevel)
      ? src.bannerLevel
      : DEFAULT_LOGIN_PAGE_CONFIG.bannerLevel;

  const heroPosition = src.heroPosition === 'end' ? 'end' : 'start';
  const layoutDensity = src.layoutDensity === 'compact' ? 'compact' : 'comfortable';
  const defaultColorScheme =
    src.defaultColorScheme === 'dark' || src.defaultColorScheme === 'light'
      ? src.defaultColorScheme
      : 'system';

  return {
    showHeader: asBool(src.showHeader, DEFAULT_LOGIN_PAGE_CONFIG.showHeader),
    showHeaderLogo: asBool(src.showHeaderLogo, DEFAULT_LOGIN_PAGE_CONFIG.showHeaderLogo),
    brandFr: asStr(src.brandFr, 80),
    brandAr: asStr(src.brandAr, 80),
    showPwaButton: asBool(src.showPwaButton, DEFAULT_LOGIN_PAGE_CONFIG.showPwaButton),
    showLangToggle: asBool(src.showLangToggle, DEFAULT_LOGIN_PAGE_CONFIG.showLangToggle),
    showThemeToggle: asBool(src.showThemeToggle, DEFAULT_LOGIN_PAGE_CONFIG.showThemeToggle),

    showHeroPanel: asBool(src.showHeroPanel, DEFAULT_LOGIN_PAGE_CONFIG.showHeroPanel),
    heroPosition,
    heroBackgroundPreset: preset,
    heroCustomImageUrl: isSafeLoginImageUrl(customUrl) ? customUrl : '',
    heroImageOpacity: Math.max(0, Math.min(100, opacityRaw)),
    showHeroEmblem: asBool(src.showHeroEmblem, DEFAULT_LOGIN_PAGE_CONFIG.showHeroEmblem),
    republicFr: asStr(src.republicFr, 120),
    republicAr: asStr(src.republicAr, 120),
    agencyFr: asStr(src.agencyFr, 120),
    agencyAr: asStr(src.agencyAr, 120),
    heroTitleFr: asStr(src.heroTitleFr, 140),
    heroTitleAr: asStr(src.heroTitleAr, 140),
    heroDescFr: asStr(src.heroDescFr, 320),
    heroDescAr: asStr(src.heroDescAr, 320),
    showStatsCards: asBool(src.showStatsCards, DEFAULT_LOGIN_PAGE_CONFIG.showStatsCards),
    stats,
    showHeroCaption: asBool(src.showHeroCaption, DEFAULT_LOGIN_PAGE_CONFIG.showHeroCaption),
    heroCaptionFr: asStr(src.heroCaptionFr, 120),
    heroCaptionAr: asStr(src.heroCaptionAr, 120),

    showTopAccentBar: asBool(src.showTopAccentBar, DEFAULT_LOGIN_PAGE_CONFIG.showTopAccentBar),
    showSecurityBadge: asBool(src.showSecurityBadge, DEFAULT_LOGIN_PAGE_CONFIG.showSecurityBadge),
    securityBadgeFr: asStr(src.securityBadgeFr, 80),
    securityBadgeAr: asStr(src.securityBadgeAr, 80),
    titleFr: asStr(src.titleFr, 120),
    titleAr: asStr(src.titleAr, 120),
    subtitleFr: asStr(src.subtitleFr, 200),
    subtitleAr: asStr(src.subtitleAr, 200),
    setupTitleFr: asStr(src.setupTitleFr, 120),
    setupTitleAr: asStr(src.setupTitleAr, 120),
    setupSubtitleFr: asStr(src.setupSubtitleFr, 220),
    setupSubtitleAr: asStr(src.setupSubtitleAr, 220),
    submitLabelFr: asStr(src.submitLabelFr, 80),
    submitLabelAr: asStr(src.submitLabelAr, 80),
    setupSubmitLabelFr: asStr(src.setupSubmitLabelFr, 80),
    setupSubmitLabelAr: asStr(src.setupSubmitLabelAr, 80),
    showCapsLockWarning: asBool(src.showCapsLockWarning, DEFAULT_LOGIN_PAGE_CONFIG.showCapsLockWarning),
    showForgotPassword: asBool(src.showForgotPassword, DEFAULT_LOGIN_PAGE_CONFIG.showForgotPassword),
    forgotHintFr: asStr(src.forgotHintFr, 260),
    forgotHintAr: asStr(src.forgotHintAr, 260),
    showSecurityNote: asBool(src.showSecurityNote, DEFAULT_LOGIN_PAGE_CONFIG.showSecurityNote),
    securityNoteFr: asStr(src.securityNoteFr, 260),
    securityNoteAr: asStr(src.securityNoteAr, 260),
    showSupportContact: asBool(src.showSupportContact, DEFAULT_LOGIN_PAGE_CONFIG.showSupportContact),
    supportPhone: asStr(src.supportPhone, 40),
    supportEmail: asStr(src.supportEmail, 100),
    showSeedDemoCheckbox: asBool(src.showSeedDemoCheckbox, DEFAULT_LOGIN_PAGE_CONFIG.showSeedDemoCheckbox),

    bannerEnabled: asBool(src.bannerEnabled, DEFAULT_LOGIN_PAGE_CONFIG.bannerEnabled),
    bannerLevel,
    bannerTitleFr: asStr(src.bannerTitleFr, 100),
    bannerTitleAr: asStr(src.bannerTitleAr, 100),
    bannerMessageFr: asStr(src.bannerMessageFr, 320),
    bannerMessageAr: asStr(src.bannerMessageAr, 320),
    maintenanceMode: asBool(src.maintenanceMode, DEFAULT_LOGIN_PAGE_CONFIG.maintenanceMode),
    maintenanceBlockNonAdmin: asBool(
      src.maintenanceBlockNonAdmin,
      DEFAULT_LOGIN_PAGE_CONFIG.maintenanceBlockNonAdmin
    ),
    maintenanceMessageFr: asStr(src.maintenanceMessageFr, 320),
    maintenanceMessageAr: asStr(src.maintenanceMessageAr, 320),

    showFooter: asBool(src.showFooter, DEFAULT_LOGIN_PAGE_CONFIG.showFooter),
    footerTextFr: asStr(src.footerTextFr, 140),
    footerTextAr: asStr(src.footerTextAr, 140),
    showPrivacyLink: asBool(src.showPrivacyLink, DEFAULT_LOGIN_PAGE_CONFIG.showPrivacyLink),
    showTermsLink: asBool(src.showTermsLink, DEFAULT_LOGIN_PAGE_CONFIG.showTermsLink),
    showCookieLink: asBool(src.showCookieLink, DEFAULT_LOGIN_PAGE_CONFIG.showCookieLink),

    showGlows: asBool(src.showGlows, DEFAULT_LOGIN_PAGE_CONFIG.showGlows),
    layoutDensity,
    defaultColorScheme,
  };
}

export function countVisibleLoginSections(config: LoginPageConfig): {
  visible: number;
  total: number;
} {
  const checks = [
    config.showHeader,
    config.showHeroPanel,
    config.showHeroPanel && config.showStatsCards && config.stats.some((s) => s.enabled),
    config.showSecurityBadge,
    config.showForgotPassword,
    config.showSecurityNote,
    config.showSupportContact,
    config.showFooter,
    config.showGlows,
  ];
  return {
    visible: checks.filter(Boolean).length,
    total: checks.length,
  };
}
