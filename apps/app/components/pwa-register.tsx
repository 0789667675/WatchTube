'use client';

import { useEffect } from 'react';
import { PwaInstallPrompt } from '../../web/src/components/pwa/PwaInstall';

export function PwaRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return;
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Progressive enhancement: the app works without a service worker.
    });
  }, []);

  return <PwaInstallPrompt />;
}
