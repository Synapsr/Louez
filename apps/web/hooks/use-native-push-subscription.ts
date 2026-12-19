"use client";

import * as React from "react";

import { useMutation } from "@tanstack/react-query";
import { log } from "evlog/next/client";
import { useLocale } from "next-intl";

import type { PushState, UsePushSubscription } from "@/hooks/use-push-subscription";
import { useNativeApp } from "@/hooks/use-native-app";
import { openAppSettings, pushStatus, requestPush } from "@/lib/native/capabilities";
import type { NativePushStatus } from "@/lib/native/protocol";
import {
  isNativePushTurnedOff,
  nativePushRegistration,
  setNativePushTurnedOff,
} from "@/lib/native/push-registration";
import { orpc } from "@/lib/orpc/react";

/**
 * Push inside the Louez app: the phone's permission through the bridge
 * (`push.getStatus`, `push.requestPermission`) and the Expo token sent to the
 * server, instead of web push. Same shape as the web hook, so the push primer
 * and the notification settings work unchanged. `enabled` is false on the web.
 */
export function useNativePushSubscription(enabled: boolean): UsePushSubscription {
  const app = useNativeApp();
  const locale = useLocale();
  const registerMutation = useMutation(
    orpc.dashboard.notifications.registerNativePush.mutationOptions(),
  );
  const unregisterMutation = useMutation(
    orpc.dashboard.notifications.unregisterNativePush.mutationOptions(),
  );
  // undefined while asking the app, null when it cannot answer.
  const [status, setStatus] = React.useState<NativePushStatus | null | undefined>(undefined);
  const [turnedOff, setTurnedOff] = React.useState(false);

  React.useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    setTurnedOff(isNativePushTurnedOff(window.localStorage));
    pushStatus().then((next) => {
      if (!cancelled) setStatus(next);
    });
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  const appIdentity = () => ({
    platform: app.platform ?? "ios",
    appVersion: window.LouezNative?.appVersion ?? app.appVersion ?? "unknown",
    locale,
  });

  const enable = async (): Promise<boolean> => {
    const next = await requestPush();
    setStatus(next);
    const registration = next ? nativePushRegistration(next, appIdentity()) : null;
    if (!registration) return false;
    try {
      await registerMutation.mutateAsync(registration);
      setNativePushTurnedOff(window.localStorage, false);
      setTurnedOff(false);
      return true;
    } catch (error) {
      log.warn({
        action: "native_push_register_failed",
        error: error instanceof Error ? error.message : String(error),
      });
      return false;
    }
  };

  const disable = async (): Promise<void> => {
    if (status) {
      await unregisterMutation
        .mutateAsync({ installationId: status.installationId })
        .catch(() => null);
    }
    setNativePushTurnedOff(window.localStorage, true);
    setTurnedOff(true);
  };

  let state: PushState = "loading";
  if (status === null) state = "unsupported";
  else if (status) {
    if (status.status === "denied") state = "denied";
    else if (status.status === "granted" && status.token && !turnedOff) state = "subscribed";
    else state = "prompt";
  }

  return {
    state,
    platform: null,
    busy: registerMutation.isPending || unregisterMutation.isPending,
    enable,
    disable,
    openSettings: openAppSettings,
  };
}
