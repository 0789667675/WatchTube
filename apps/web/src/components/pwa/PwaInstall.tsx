import { useEffect, useState } from 'react';
import { Download, X, RefreshCw } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const DISMISSED_KEY = 'watchtube-pwa-install-dismissed';
const UPDATE_DISMISSED_KEY = 'watchtube-pwa-update-dismissed';

export function registerWatchTubeServiceWorker(): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Installation is progressive enhancement; the app works without a worker.
    });

    // Check for service worker updates
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (navigator.serviceWorker.controller) {
        window.location.reload();
      }
    });
  });
}

export function PwaInstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showInstructions, setShowInstructions] = useState(false);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let dismissed = false;
    try {
      dismissed = window.localStorage.getItem(DISMISSED_KEY) === '1';
    } catch {
      dismissed = false;
    }
    if (dismissed) return;

    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
      setVisible(true);
    };
    const onInstalled = () => {
      setVisible(false);
      setDeferredPrompt(null);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (!visible) return null;

  const dismiss = () => {
    setVisible(false);
    try {
      window.localStorage.setItem(DISMISSED_KEY, '1');
    } catch {
      // Dismissal only affects this visit if storage is unavailable.
    }
  };

  const install = async () => {
    if (!deferredPrompt) {
      setShowInstructions(true);
      return;
    }
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice.catch(() => null);
    setDeferredPrompt(null);
    if (choice?.outcome === 'accepted') {
      setVisible(false);
    }
  };

  return (
    <div
      role="complementary"
      aria-label="Install WatchTube"
      className="fixed inset-x-3 bottom-3 z-50 mx-auto max-w-md rounded-card border border-border bg-surface-light p-4 shadow-xl dark:bg-surface-dark sm:inset-x-auto sm:right-4 sm:bottom-4"
    >
      <div className="flex items-start justify-between gap-3">
        <p className="flex items-center gap-2 font-semibold">
          <Download className="h-5 w-5 text-brand-primary" aria-hidden="true" />
          Install WatchTube
        </p>
        <button type="button" onClick={dismiss} aria-label="Dismiss install prompt" className="rounded-control p-1 hover:bg-surface-hover">
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      <p className="mt-1 text-sm text-text-muted">
        Add WatchTube to your home screen or desktop for quick access. Sign-in stays on this device; videos, Studio, AI
        and support still need a connection.
      </p>
      {showInstructions && (
        <p className="mt-2 text-sm text-text-muted">
          In Chrome or Edge, open the browser menu and choose "Install WatchTube" or "Add to Home screen". On iPhone or
          iPad, tap Share, then "Add to Home Screen".
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void install()}
          className="min-h-10 rounded-control bg-brand-action px-4 py-2 text-sm font-semibold text-brand-foreground hover:bg-brand-action-hover"
        >
          Install app
        </button>
        <button
          type="button"
          onClick={() => { if (!deferredPrompt) setShowInstructions(true); else setShowInstructions((value) => !value); }}
          className="min-h-10 rounded-control border border-border px-4 py-2 text-sm font-medium hover:bg-surface-hover"
        >
          How to install
        </button>
        <button
          type="button"
          onClick={dismiss}
          className="min-h-10 rounded-control px-3 py-2 text-sm font-medium text-text-muted hover:bg-surface-hover"
        >
          Not now
        </button>
      </div>
    </div>
  );
}

export function PwaUpdatePrompt() {
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

    try {
      const dismissedValue = window.localStorage.getItem(UPDATE_DISMISSED_KEY);
      if (dismissedValue === '1') return;
    } catch {
      // Ignore storage errors
    }

    const registrationPromise = navigator.serviceWorker.ready.then((reg) => {
      reg.addEventListener('updatefound', () => {
        const newWorker = reg.installing;
        if (newWorker) {
          newWorker.addEventListener('statechange', () => {
            if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
              setUpdateAvailable(true);
            }
          });
        }
      });

      // Also check for updates periodically
      const interval = setInterval(() => {
        reg.update().catch(() => {});
      }, 60 * 60 * 1000); // Every hour

      return () => clearInterval(interval);
    });

    return () => {
      registrationPromise.then(() => {
        // Cleanup if needed
      });
    };
  }, []);

  const handleUpdate = () => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.ready.then((reg) => {
        if (reg.waiting) {
          reg.waiting.postMessage({ type: 'SKIP_WAITING' });
        }
      });
    }
  };

  const handleDismiss = () => {
    setDismissed(true);
    try {
      window.localStorage.setItem(UPDATE_DISMISSED_KEY, '1');
    } catch {
      // Ignore storage errors
    }
  };

  if (!updateAvailable || dismissed) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="App update available"
      className="fixed inset-x-3 bottom-3 z-50 mx-auto max-w-md rounded-card border border-border bg-surface-light p-4 shadow-xl dark:bg-surface-dark sm:inset-x-auto sm:right-4 sm:bottom-4"
    >
      <div className="flex items-start justify-between gap-3">
        <p className="flex items-center gap-2 font-semibold">
          <RefreshCw className="h-5 w-5 text-brand-primary animate-spin" aria-hidden="true" />
          Update available
        </p>
        <button type="button" onClick={handleDismiss} aria-label="Dismiss update prompt" className="rounded-control p-1 hover:bg-surface-hover">
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      <p className="mt-1 text-sm text-text-muted">
        A new version of WatchTube is ready. Refresh to get the latest features and fixes.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => { handleUpdate(); window.location.reload(); }}
          className="min-h-10 rounded-control bg-brand-action px-4 py-2 text-sm font-semibold text-brand-foreground hover:bg-brand-action-hover"
        >
          Refresh now
        </button>
        <button
          type="button"
          onClick={handleDismiss}
          className="min-h-10 rounded-control px-3 py-2 text-sm font-medium text-text-muted hover:bg-surface-hover"
        >
          Later
        </button>
      </div>
    </div>
  );
}