"use client";

import { useEffect } from "react";

import { useMutation } from "@tanstack/react-query";
import { useLocale } from "next-intl";

import { useNativeApp } from "@/hooks/use-native-app";
import { subscribeNativeEvents } from "@/lib/native/bridge";
import { pushStatus } from "@/lib/native/capabilities";
import {
  type NativePushIdentity,
  clearNativePushRegistration,
  isNativePushTurnedOff,
  markNativePushRegistered,
  nativePushRegistration,
  pendingNativePushRevocation,
  revokeNativePushOnDenial,
  shouldRegisterNativePush,
} from "@/lib/native/push-registration";
import { orpc } from "@/lib/orpc/react";

/**
 * Once notifications are allowed, the app's token stays registered without
 * asking anything: sent again at start and on every return to the app (the
 * permission may have been given in the phone's settings meanwhile), for a
 * new account or session, and at most once a day otherwise. Turned off in the
 * settings, nothing is sent, and a removal the server did not confirm is sent
 * again. Denied in the phone's settings, the registration is removed until
 * they allow notifications again; a phone that only failed to read its token
 * keeps it.
 */
export function useNativePushResync({ userId, sessionKey }: NativePushIdentity) {
  const { platform, appVersion } = useNativeApp();
  const locale = useLocale();
  const { mutateAsync: register } = useMutation(
    orpc.dashboard.notifications.registerNativePush.mutationOptions(),
  );
  const { mutateAsync: unregister } = useMutation(
    orpc.dashboard.notifications.unregisterNativePush.mutationOptions(),
  );

  useEffect(() => {
    if (!platform) return;
    const storage = window.localStorage;
    let running = false;

    const revokePending = async () => {
      const installationId = pendingNativePushRevocation(storage);
      if (!installationId) return;
      await unregister({ installationId });
      clearNativePushRegistration(storage);
    };

    const sync = async () => {
      if (running) return;
      running = true;
      try {
        if (isNativePushTurnedOff(storage)) {
          await revokePending();
          return;
        }
        const status = await pushStatus();
        if (status?.status === "denied") {
          if (revokeNativePushOnDenial(storage)) await revokePending();
          return;
        }
        const registration = status
          ? nativePushRegistration(status, {
              platform,
              appVersion: window.LouezNative?.appVersion ?? appVersion ?? "unknown",
              locale,
            })
          : null;
        if (!registration) return;
        const record = {
          userId,
          sessionKey,
          installationId: registration.installationId,
          token: registration.token,
        };
        if (!shouldRegisterNativePush(storage, record, Date.now())) return;
        await register(registration);
        // Turned off while the registration was on its way: take it back.
        if (isNativePushTurnedOff(storage)) {
          await unregister({ installationId: registration.installationId });
          return;
        }
        markNativePushRegistered(storage, record, Date.now());
      } catch {
        // Tried again at the next start or return to the app.
      } finally {
        running = false;
      }
    };

    void sync();
    return subscribeNativeEvents((event) => {
      if (event.type === "app.foreground") void sync();
    });
  }, [appVersion, locale, platform, register, sessionKey, unregister, userId]);
}
