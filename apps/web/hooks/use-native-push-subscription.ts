"use client";

import * as React from "react";

import { useMutation } from "@tanstack/react-query";
import { log } from "evlog/next/client";
import { useLocale } from "next-intl";

import type { PushState, UsePushSubscription } from "@/hooks/use-push-subscription";
import { useNativeApp } from "@/hooks/use-native-app";
import { useNativeSession } from "@/hooks/use-native-session";
import { subscribeNativeEvents } from "@/lib/native/bridge";
import { openAppSettings, pushStatus, requestPush } from "@/lib/native/capabilities";
import type { NativePushStatus } from "@/lib/native/protocol";
import {
  clearNativePushRegistration,
  isNativePushRecordFor,
  isNativePushTurnedOff,
  markNativePushRegistered,
  markNativePushRevocationPending,
  nativePushRecordSnapshot,
  nativePushRegistration,
  registeredInstallationId,
  setNativePushTurnedOff,
  subscribeNativePushRecord,
} from "@/lib/native/push-registration";
import { orpc } from "@/lib/orpc/react";

const noRecord = () => null;
const noSubscription = () => () => undefined;

/**
 * Push inside the Louez app: the phone's permission through the bridge
 * (`push.getStatus`, `push.requestPermission`) and the Expo token sent to the
 * server, instead of web push. Same shape as the web hook, so the push primer
 * and the notification settings work unchanged. On only once the server
 * confirmed this phone for this session, whatever the phone allows. Read again
 * on every return to the app: the permission may have changed in the phone's
 * settings. `enabled` is false on the web.
 */
export function useNativePushSubscription(enabled: boolean): UsePushSubscription {
  const app = useNativeApp();
  const locale = useLocale();
  const session = useNativeSession();
  const registerMutation = useMutation(
    orpc.dashboard.notifications.registerNativePush.mutationOptions(),
  );
  const unregisterMutation = useMutation(
    orpc.dashboard.notifications.unregisterNativePush.mutationOptions(),
  );
  // undefined while asking the app, null when it cannot answer.
  const [status, setStatus] = React.useState<NativePushStatus | null | undefined>(undefined);
  const [turnedOff, setTurnedOff] = React.useState(false);
  // The server's confirmation, as this phone recorded it (lib/native/push-registration.ts).
  const record = React.useSyncExternalStore(
    enabled ? subscribeNativePushRecord : noSubscription,
    () => (enabled ? nativePushRecordSnapshot(window.localStorage) : null),
    noRecord,
  );

  React.useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const refresh = () => {
      setTurnedOff(isNativePushTurnedOff(window.localStorage));
      void pushStatus().then((next) => {
        if (!cancelled) setStatus(next);
      });
    };
    refresh();
    const unsubscribe = subscribeNativeEvents((event) => {
      if (event.type === "app.foreground") refresh();
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [enabled]);

  const identity =
    session?.signedIn && session.userId && session.sessionKey
      ? { userId: session.userId, sessionKey: session.sessionKey }
      : null;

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
    const storage = window.localStorage;
    try {
      await registerMutation.mutateAsync(registration);
      setNativePushTurnedOff(storage, false);
      setTurnedOff(false);
      if (identity) {
        const { installationId, token } = registration;
        markNativePushRegistered(storage, { ...identity, installationId, token }, Date.now());
      }
      return true;
    } catch (error) {
      log.warn({
        action: "native_push_register_failed",
        error: error instanceof Error ? error.message : String(error),
      });
      return false;
    }
  };

  /** Throws when the server did not confirm: the removal is sent again later (use-native-push-resync.ts). */
  const disable = async (): Promise<void> => {
    const storage = window.localStorage;
    const installationId = status?.installationId ?? registeredInstallationId(storage);
    // The choice holds at once: nothing registers this phone again until it is turned on.
    setNativePushTurnedOff(storage, true);
    setTurnedOff(true);
    if (!installationId) {
      clearNativePushRegistration(storage);
      return;
    }
    try {
      await unregisterMutation.mutateAsync({ installationId });
      clearNativePushRegistration(storage);
    } catch (error) {
      markNativePushRevocationPending(storage, installationId);
      throw error;
    }
  };

  const registered = Boolean(
    identity &&
    status?.token &&
    isNativePushRecordFor(record, {
      ...identity,
      installationId: status.installationId,
      token: status.token,
    }),
  );

  let state: PushState = "loading";
  if (status === null) state = "unsupported";
  else if (status) {
    if (status.status === "denied") state = "denied";
    else if (status.status === "granted" && status.token && !turnedOff && registered) {
      state = "subscribed";
    } else state = "prompt";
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
