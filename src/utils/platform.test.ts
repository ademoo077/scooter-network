import { describe, expect, it } from 'vitest';
import { buildDirectionsUrl, buildMapPinUrl, getDevicePlatform } from './platform';

function withMockNavigator(
  userAgent: string,
  platform: string,
  maxTouchPoints: number,
  fn: () => void
) {
  const prevWindow = globalThis.window;
  const prevNavigator = globalThis.navigator;

  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      matchMedia: () => ({ matches: false }),
      self: null,
      top: null,
    },
  });
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      userAgent,
      platform,
      maxTouchPoints,
      standalone: false,
    },
  });

  try {
    fn();
  } finally {
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: prevWindow,
    });
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: prevNavigator,
    });
  }
}

describe('platform helpers', () => {
  it('detects iPhone Safari vs iPadOS vs Android cleanly', () => {
    withMockNavigator(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
      'iPhone',
      5,
      () => {
        const p = getDevicePlatform();
        expect(p.isIOS).toBe(true);
        expect(p.isIOSSafari).toBe(true);
        expect(p.isAndroid).toBe(false);
        expect(p.supportsWebPush).toBe(false);
        const dir = buildDirectionsUrl({
          destination: { lat: 36.7538, lng: 3.0588 },
          origin: { lat: 36.75, lng: 3.05 },
        });
        expect(dir.startsWith('https://maps.apple.com/?daddr=36.753800,3.058800')).toBe(true);
        const pin = buildMapPinUrl(36.7538, 3.0588, 'ALG-01');
        expect(pin.startsWith('https://maps.apple.com/?ll=36.753800,3.058800')).toBe(true);
      }
    );

    withMockNavigator(
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15',
      'MacIntel',
      5,
      () => {
        const p = getDevicePlatform();
        expect(p.isIOS).toBe(true);
        expect(p.isIPadOS).toBe(true);
      }
    );

    withMockNavigator(
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Mobile Safari/537.36',
      'Linux armv8l',
      5,
      () => {
        const p = getDevicePlatform();
        expect(p.isIOS).toBe(false);
        expect(p.isAndroid).toBe(true);
        const dir = buildDirectionsUrl({
          destination: { lat: 36.7538, lng: 3.0588 },
        });
        expect(
          dir.startsWith('https://www.google.com/maps/dir/?api=1&destination=36.753800,3.058800')
        ).toBe(true);
        const pin = buildMapPinUrl(36.7538, 3.0588);
        expect(
          pin.startsWith('https://www.google.com/maps/search/?api=1&query=36.753800,3.058800')
        ).toBe(true);
      }
    );
  });
});
