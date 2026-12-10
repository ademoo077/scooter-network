import { useEffect, useState } from 'react';
import { getDevicePlatform, isStandaloneDisplayMode } from '../utils/platform';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

// Module-level shared store so late-mounted tabs (e.g. ScooterProfileTab)
// still receive the beforeinstallprompt captured at page load.
let sharedDeferredPrompt: BeforeInstallPromptEvent | null = null;
let sharedInstalled = isStandaloneDisplayMode();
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
    sharedInstalled = isStandaloneDisplayMode();
    notifySubscribers();
  };
  if (typeof standaloneMq.addEventListener === 'function') {
    standaloneMq.addEventListener('change', onDisplayChange);
  }
  window.addEventListener('pageshow', onDisplayChange);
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

  const plat = getDevicePlatform();
  const isInstalled = sharedInstalled || plat.isStandalone;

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
    canInstall: Boolean(sharedDeferredPrompt) && !isInstalled,
    isIOS: plat.isIOS && !isInstalled,
    isIOSSafari: plat.isIOSSafari && !isInstalled,
    isAndroid: plat.isAndroid && !isInstalled,
    isMobile: plat.isMobile && !isInstalled,
    isInIframe: plat.isInIframe,
    isInstalled,
    install,
  };
}
