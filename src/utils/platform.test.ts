import assert from 'node:assert/strict';
import test from 'node:test';
import { buildDirectionsUrl, buildMapPinUrl, getDevicePlatform } from './platform.ts';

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

test('detects iPhone Safari vs iPadOS vs Android cleanly', () => {
  withMockNavigator(
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
    'iPhone',
    5,
    () => {
      const p = getDevicePlatform();
      assert.equal(p.isIOS, true);
      assert.equal(p.isIOSSafari, true);
      assert.equal(p.isAndroid, false);
      assert.equal(p.supportsWebPush, false);
      const dir = buildDirectionsUrl({
        destination: { lat: 36.7538, lng: 3.0588 },
        origin: { lat: 36.75, lng: 3.05 },
      });
      assert.ok(dir.startsWith('https://maps.apple.com/?daddr=36.753800,3.058800'));
      const pin = buildMapPinUrl(36.7538, 3.0588, 'ALG-01');
      assert.ok(pin.startsWith('https://maps.apple.com/?ll=36.753800,3.058800'));
    }
  );

  withMockNavigator(
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15',
    'MacIntel',
    5,
    () => {
      const p = getDevicePlatform();
      assert.equal(p.isIOS, true);
      assert.equal(p.isIPadOS, true);
    }
  );

  withMockNavigator(
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Mobile Safari/537.36',
    'Linux armv8l',
    5,
    () => {
      const p = getDevicePlatform();
      assert.equal(p.isIOS, false);
      assert.equal(p.isAndroid, true);
      const dir = buildDirectionsUrl({
        destination: { lat: 36.7538, lng: 3.0588 },
      });
      assert.ok(dir.startsWith('https://www.google.com/maps/dir/?api=1&destination=36.753800,3.058800'));
      const pin = buildMapPinUrl(36.7538, 3.0588);
      assert.ok(pin.startsWith('https://www.google.com/maps/search/?api=1&query=36.753800,3.058800'));
    }
  );
});
