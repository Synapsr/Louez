"use client";

import { useEffect } from "react";

import { useMutation } from "@tanstack/react-query";
import { useLocale } from "next-intl";

import { useStore } from "@/contexts/store-context";
import { useNativeApp } from "@/hooks/use-native-app";
import { pushStatus } from "@/lib/native/capabilities";
import {
  isNativePushTurnedOff,
  markNativePushSynced,
  nativePushRegistration,
  shouldResyncNativePush,
} from "@/lib/native/push-registration";
import { orpc } from "@/lib/orpc/react";

/**
 * Once notifications are allowed, the app's token follows the store without
 * asking anything: sent again at start and on a store change, at most once a
 * day per store, unless they were turned off in the settings.
 */
export function useNativePushResync() {
  const { storeId } = useStore();
  const { platform, appVersion } = useNativeApp();
  const locale = useLocale();
  const { mutateAsync: register } = useMutation(
    orpc.dashboard.notifications.registerNativePush.mutationOptions(),
  );

  useEffect(() => {
    if (!platform) return;
    const storage = window.localStorage;
    if (isNativePushTurnedOff(storage)) return;
    let cancelled = false;

    void pushStatus().then(async (status) => {
      if (cancelled || !status) return;
      const registration = nativePushRegistration(status, {
        platform,
        appVersion: window.LouezNative?.appVersion ?? appVersion ?? "unknown",
        locale,
      });
      const now = Date.now();
      if (!registration) return;
      if (!shouldResyncNativePush({ storage, storeId, token: registration.token, now })) return;
      try {
        await register(registration);
        markNativePushSynced({ storage, storeId, token: registration.token, now });
      } catch {
        // Tried again at the next start.
      }
    });

    return () => {
      cancelled = true;
    };
  }, [appVersion, locale, platform, register, storeId]);
}
