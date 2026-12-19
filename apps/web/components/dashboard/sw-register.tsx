'use client';

import { useEffect } from 'react';

import { useNativeApp } from '@/hooks/use-native-app';

/**
 * Registers the dashboard service worker (used for web push). Mounted once in
 * the dashboard layout; a no-op where service workers aren't supported.
 */
export function SwRegister() {
  const { isNativeApp } = useNativeApp();

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
      return;
    }
    if (isNativeApp) {
      // The worker only carries web push, which the Louez app replaces with
      // its own: one left from an earlier visit would notify twice.
      void navigator.serviceWorker
        .getRegistrations()
        .then((registrations) =>
          Promise.all(registrations.map((registration) => registration.unregister())),
        )
        .catch(() => {});
      return;
    }
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Registration fails on unsupported/insecure contexts — push is then
      // simply unavailable; nothing else depends on it.
    });
  }, [isNativeApp]);

  return null;
}
