export interface DevicePlatformInfo {
  isIOS: boolean;
  isIPadOS: boolean;
  isIOSSafari: boolean;
  isIOSChrome: boolean;
  isAndroid: boolean;
  isMobile: boolean;
  isStandalone: boolean;
  isInIframe: boolean;
  supportsWebPush: boolean;
  supportsBatteryApi: boolean;
}

export function isStandaloneDisplayMode(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: window-controls-overlay)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone ===
        true
    );
  } catch {
    return false;
  }
}

export function getDevicePlatform(): DevicePlatformInfo {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      isIOS: false,
      isIPadOS: false,
      isIOSSafari: false,
      isIOSChrome: false,
      isAndroid: false,
      isMobile: false,
      isStandalone: false,
      isInIframe: false,
      supportsWebPush: false,
      supportsBatteryApi: false,
    };
  }

  const ua = navigator.userAgent || '';
  const platform = navigator.platform || '';
  const maxTouchPoints = navigator.maxTouchPoints ?? 0;

  const isIPadOS = platform === 'MacIntel' && maxTouchPoints > 1;
  const isIOSDevice =
    (/iPad|iPhone|iPod/.test(ua) || isIPadOS) &&
    !(window as unknown as { MSStream?: unknown }).MSStream;

  const isIOSChrome = isIOSDevice && /CriOS/i.test(ua);
  const isIOSSafari =
    isIOSDevice &&
    /Safari/i.test(ua) &&
    !/CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo/i.test(ua);

  const isAndroid = /Android/i.test(ua);
  const isMobile = isIOSDevice || isAndroid || /Mobi/i.test(ua);
  const isStandalone = isStandaloneDisplayMode();

  let isInIframe = false;
  try {
    isInIframe = window.self !== window.top;
  } catch {
    isInIframe = true;
  }

  const supportsWebPush =
    'Notification' in window &&
    (!isIOSDevice || isStandalone);

  const supportsBatteryApi =
    typeof (navigator as Navigator & { getBattery?: unknown }).getBattery ===
    'function';

  return {
    isIOS: isIOSDevice,
    isIPadOS,
    isIOSSafari,
    isIOSChrome,
    isAndroid,
    isMobile,
    isStandalone,
    isInIframe,
    supportsWebPush,
    supportsBatteryApi,
  };
}

/**
 * Builds a turn-by-turn directions URL that works natively on both iOS (Apple Maps)
 * and Android / Desktop (Google Maps).
 * Multi-stop tours with intermediate waypoints fall back to Google Maps web URL.
 */
export function buildDirectionsUrl(params: {
  destination: { lat: number; lng: number };
  origin?: { lat: number; lng: number } | null;
  waypoints?: { lat: number; lng: number }[];
}): string {
  const { destination, origin, waypoints = [] } = params;
  const destStr = `${destination.lat.toFixed(6)},${destination.lng.toFixed(6)}`;
  const { isIOS } = getDevicePlatform();

  if (isIOS && waypoints.length === 0) {
    const saddr = origin
      ? `&saddr=${origin.lat.toFixed(6)},${origin.lng.toFixed(6)}`
      : '';
    return `https://maps.apple.com/?daddr=${destStr}${saddr}&dirflg=d`;
  }

  const originParam = origin
    ? `&origin=${origin.lat.toFixed(6)},${origin.lng.toFixed(6)}`
    : '';
  const waypointsParam =
    waypoints.length > 0
      ? `&waypoints=${encodeURIComponent(
          waypoints
            .map((w) => `${w.lat.toFixed(6)},${w.lng.toFixed(6)}`)
            .join('|')
        )}`
      : '';

  return `https://www.google.com/maps/dir/?api=1${originParam}&destination=${destStr}${waypointsParam}&travelmode=driving`;
}

/**
 * Builds a single-pin inspection URL using Apple Maps on iOS and Google Maps on Android/Desktop.
 */
export function buildMapPinUrl(
  lat: number,
  lng: number,
  label?: string
): string {
  const latStr = lat.toFixed(6);
  const lngStr = lng.toFixed(6);
  const { isIOS } = getDevicePlatform();
  if (isIOS) {
    const q = label ? `&q=${encodeURIComponent(label)}` : '';
    return `https://maps.apple.com/?ll=${latStr},${lngStr}${q}`;
  }
  return `https://www.google.com/maps/search/?api=1&query=${latStr},${lngStr}`;
}
