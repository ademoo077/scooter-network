import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function checkStandaloneInstalled(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: window-controls-overlay)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

// Module-level shared store so late-mounted tabs (e.g. ScooterProfileTab)
// still receive the beforeinstallprompt captured at page load.
let sharedDeferredPrompt: BeforeInstallPromptEvent | null = null;
let sharedInstalled = checkStandaloneInstalled();
let listenersAttached = false;
const subscribers = new Set<() => void>();

function notifySubscribers() {
  for (const cb of subscribers) {
    cb();
  }
}

function ensureGlobalPwaListeners() {
  if (typeof window === 'undefined' || listenersAttached) return;
  listenersAttached = true;

  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    sharedDeferredPrompt = e as BeforeInstallPromptEvent;
    notifySubscribers();
  });

  window.addEventListener('appinstalled', () => {
    sharedInstalled = true;
    sharedDeferredPrompt = null;
    notifySubscribers();
  });

  const standaloneMq = window.matchMedia('(display-mode: standalone)');
  const onDisplayChange = () => {
    sharedInstalled = checkStandaloneInstalled();
    notifySubscribers();
  };
  if (typeof standaloneMq.addEventListener === 'function') {
    standaloneMq.addEventListener('change', onDisplayChange);
  }
}

export function usePWAInstall() {
  ensureGlobalPwaListeners();

  const [, setTick] = useState(0);

  useEffect(() => {
    const cb = () => setTick((n) => n + 1);
    subscribers.add(cb);
    return () => {
      subscribers.delete(cb);
    };
  }, []);

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const platform = typeof navigator !== 'undefined' ? navigator.platform : '';
  const maxTouchPoints =
    typeof navigator !== 'undefined' ? navigator.maxTouchPoints ?? 0 : 0;

  const isIOS =
    typeof window !== 'undefined' &&
    (/iPad|iPhone|iPod/.test(ua) || (platform === 'MacIntel' && maxTouchPoints > 1)) &&
    !(window as unknown as { MSStream?: unknown }).MSStream;

  const isIOSSafari =
    isIOS &&
    /Safari/i.test(ua) &&
    !/CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo/i.test(ua);

  const isAndroid = /Android/i.test(ua);
  const isMobile = isIOS || isAndroid || /Mobi/i.test(ua);
  const isInIframe =
    typeof window !== 'undefined' &&
    (() => {
      try {
        return window.self !== window.top;
      } catch {
        return true;
      }
    })();

  const install = async () => {
    if (!sharedDeferredPrompt) return false;
    await sharedDeferredPrompt.prompt();
    const choice = await sharedDeferredPrompt.userChoice;
    sharedDeferredPrompt = null;
    if (choice.outcome === 'accepted') {
      sharedInstalled = true;
      notifySubscribers();
      return true;
    }
    notifySubscribers();
    return false;
  };

  return {
    canInstall: Boolean(sharedDeferredPrompt) && !sharedInstalled,
    isIOS: isIOS && !sharedInstalled,
    isIOSSafari: isIOSSafari && !sharedInstalled,
    isAndroid: isAndroid && !sharedInstalled,
    isMobile: isMobile && !sharedInstalled,
    isInIframe,
    isInstalled: sharedInstalled,
    install,
  };
}
