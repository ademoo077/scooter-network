import { SocialPageRecord, SocialPlatform } from '../types/anomaly';
import { REAL_SOCIAL_PAGES } from './realData';

export const SOCIAL_PLATFORMS: {
  id: SocialPlatform;
  label: string;
  color: string;
}[] = [
  { id: 'facebook', label: 'Facebook', color: '#1877f2' },
  { id: 'instagram', label: 'Instagram', color: '#e1306c' },
  { id: 'tiktok', label: 'TikTok', color: '#0f172a' },
  { id: 'x', label: 'X / Twitter', color: '#334155' },
  { id: 'autre', label: 'Autre source', color: '#64748b' },
];

export const INITIAL_SOCIAL_PAGES: SocialPageRecord[] = REAL_SOCIAL_PAGES.map(
  (page) => ({ ...page })
);

export function getSocialPlatformLabel(platform: SocialPlatform): string {
  return (
    SOCIAL_PLATFORMS.find((p) => p.id === platform)?.label ?? 'Autre source'
  );
}
