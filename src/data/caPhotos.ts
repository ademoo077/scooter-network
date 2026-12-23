import { CIRCONSCRIPTIONS } from './anomaliesData';
import type { CirconscriptionId, CirconscriptionMeta } from '../types/anomaly';

export interface CaPhotoConfig {
  /** Local architectural photograph path under /public/assets/aistudio/ */
  src: string;
  /** CSS object-position focal point tuned to keep the building facade/signage framed */
  objectPosition: string;
  /** Subtle scale zoom to remove edge margins (El Harrach zoomed to central aerial band) */
  scale: number;
  /** Extra dark linear scrim opacity floor (0–1) tuned to photo brightness for WCAG AAA text */
  scrimStrength: number;
  /** Restrained institutional accent color harmonized with the CA facade */
  accentHex: string;
}

/**
 * Single centralized registry mapping each of the 14 Circonscriptions Administratives
 * to its real local photograph in /public/assets/aistudio/.
 * Text names & communes are ALWAYS read dynamically from CIRCONSCRIPTIONS in anomaliesData.ts.
 */
export const CA_PHOTO_REGISTRY: Record<CirconscriptionId, CaPhotoConfig> = {
  sidi_mhamed: {
    src: '/assets/aistudio/___________9a641a94.jpg',
    objectPosition: '50% 42%',
    scale: 1.04,
    scrimStrength: 0.78,
    accentHex: '#38bdf8',
  },
  bab_el_oued: {
    src: '/assets/aistudio/___________b4f7436a.jpg',
    objectPosition: '50% 38%',
    scale: 1.05,
    scrimStrength: 0.76,
    accentHex: '#60a5fa',
  },
  hussein_dey: {
    src: '/assets/aistudio/_________e7028675.jpg',
    objectPosition: '50% 44%',
    scale: 1.04,
    scrimStrength: 0.76,
    accentHex: '#2dd4bf',
  },
  bir_mourad_rais: {
    src: '/assets/aistudio/______________fe74d004.jpg',
    objectPosition: '50% 42%',
    scale: 1.04,
    scrimStrength: 0.8,
    accentHex: '#fbbf24',
  },
  el_harrach: {
    // Cropped tightly to the central aerial panorama band of Oued El Harrach
    // to completely exclude the top green graphic banner and bottom curve.
    src: '/assets/aistudio/_______41cb04b1.jpg',
    objectPosition: '50% 54%',
    scale: 1.85,
    scrimStrength: 0.8,
    accentHex: '#34d399',
  },
  bouzareah: {
    src: '/assets/aistudio/________3f731841.jpg',
    objectPosition: '50% 38%',
    scale: 1.04,
    scrimStrength: 0.82,
    accentHex: '#93c5fd',
  },
  draria: {
    src: '/assets/aistudio/_______41f088a2.jpg',
    objectPosition: '50% 42%',
    scale: 1.04,
    scrimStrength: 0.78,
    accentHex: '#38bdf8',
  },
  birtouta: {
    src: '/assets/aistudio/_________2da4c3be.jpg',
    objectPosition: '50% 44%',
    scale: 1.04,
    scrimStrength: 0.78,
    accentHex: '#34d399',
  },
  zeralda: {
    src: '/assets/aistudio/_______12c77c0e.jpg',
    objectPosition: '50% 48%',
    scale: 1.05,
    scrimStrength: 0.72,
    accentHex: '#22d3ee',
  },
  sidi_abdallah: {
    src: '/assets/aistudio/______________bd01f87d.jpg',
    objectPosition: '50% 42%',
    scale: 1.04,
    scrimStrength: 0.78,
    accentHex: '#60a5fa',
  },
  cheraga: {
    src: '/assets/aistudio/________f9cf5bda.jpg',
    objectPosition: '50% 36%',
    scale: 1.04,
    scrimStrength: 0.82,
    accentHex: '#fbbf24',
  },
  baraki: {
    src: '/assets/aistudio/______54424d41.jpg',
    objectPosition: '50% 44%',
    scale: 1.04,
    scrimStrength: 0.78,
    accentHex: '#38bdf8',
  },
  dar_el_beida: {
    src: '/assets/aistudio/______________06d10735.jpg',
    objectPosition: '50% 34%',
    scale: 1.04,
    scrimStrength: 0.84,
    accentHex: '#f59e0b',
  },
  rouiba: {
    src: '/assets/aistudio/________470a8517.jpg',
    objectPosition: '50% 36%',
    scale: 1.05,
    scrimStrength: 0.82,
    accentHex: '#10b981',
  },
};

export interface CaIdentityInfo {
  def: CirconscriptionMeta;
  photo: CaPhotoConfig;
  arabicTitle: string;
  frenchTitle: string;
  shortFrenchTitle: string;
}

function frenchPreposition(label: string): string {
  const normalized = label
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (/^[aeiouyh]/.test(normalized)) {
    return "d'";
  }
  return 'de ';
}

export function getCaIdentity(
  circonscriptionId: CirconscriptionId | null | undefined
): CaIdentityInfo | null {
  if (!circonscriptionId) return null;
  const def = CIRCONSCRIPTIONS.find((c) => c.id === circonscriptionId);
  if (!def) return null;
  const photo = CA_PHOTO_REGISTRY[def.id];
  const prep = frenchPreposition(def.label);
  return {
    def,
    photo,
    arabicTitle: `دائرة ${def.labelAr}`,
    frenchTitle: `Circonscription Administrative ${prep}${def.label}`,
    shortFrenchTitle: `CA ${def.label}`,
  };
}
