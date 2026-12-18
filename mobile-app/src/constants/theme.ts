export interface AppPalette {
  dark: boolean;
  canvas: string;
  canvasSoft: string;
  surface: string;
  ink: string;
  muted: string;
  line: string;
  lineStrong: string;
  primary: string;
  primaryBright: string;
  primarySolid: string;
  primaryTint: string;
  emerald: string;
  emeraldTint: string;
  amber: string;
  amberTint: string;
  ruby: string;
  rubyTint: string;
  sky: string;
  white: string;
  skeletonBase: string;
  skeletonHighlight: string;
}

// High-Visibility Daylight Terrain Palette (60-30-10, WCAG AA+ outdoor legibility)
export const LIGHT_PALETTE: AppPalette = {
  dark: false,
  canvas: '#F8FAFC',
  canvasSoft: '#EFF4FA',
  surface: '#FFFFFF',
  ink: '#0A1628',
  muted: '#475569',
  line: '#CBD5E1',
  lineStrong: '#94A3B8',
  primary: '#0B3A8F',
  primaryBright: '#1D4ED8',
  primarySolid: '#0B3A8F',
  primaryTint: '#E8F0FE',
  emerald: '#047857',
  emeraldTint: '#ECFDF5',
  amber: '#B45309',
  amberTint: '#FFFBEB',
  ruby: '#BE123C',
  rubyTint: '#FFF1F2',
  sky: '#0369A1',
  white: '#FFFFFF',
  skeletonBase: '#E2E8F0',
  skeletonHighlight: '#F1F5F9',
};

// High-Contrast Night Cockpit Palette
export const DARK_PALETTE: AppPalette = {
  dark: true,
  canvas: '#060E1A',
  canvasSoft: '#0D1B2E',
  surface: '#11223A',
  ink: '#F1F5F9',
  muted: '#94A3B8',
  line: '#1E3352',
  lineStrong: '#334E73',
  primary: '#60A5FA',
  primaryBright: '#93C5FD',
  primarySolid: '#1D4ED8',
  primaryTint: '#13284A',
  emerald: '#34D399',
  emeraldTint: '#062C23',
  amber: '#FBBF24',
  amberTint: '#2E1E05',
  ruby: '#FB7185',
  rubyTint: '#360C18',
  sky: '#38BDF8',
  white: '#FFFFFF',
  skeletonBase: '#162945',
  skeletonHighlight: '#1E375C',
};

export function getPalette(darkMode: boolean): AppPalette {
  return darkMode ? DARK_PALETTE : LIGHT_PALETTE;
}

export function scaleText(base: number, xlMode: boolean): number {
  return xlMode ? Math.round(base * 1.18) : base;
}

export function touchTargetHeight(base: number, xlMode: boolean): number {
  const min = Math.max(44, base);
  return xlMode ? Math.max(52, Math.round(min * 1.15)) : min;
}
