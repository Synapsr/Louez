/**
 * Push notifications: permission, the Expo push token the web registers, the
 * Android channel, the app icon badge, and what a notification does when it
 * arrives or is tapped.
 */
import * as Crypto from "expo-crypto";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

import type { NativePushStatus, PushPermissionStatus } from "./bridge/protocol";
import { BACKEND_ORIGIN, EAS_PROJECT_ID } from "./config";
import { currentStrings } from "./i18n/use-strings";
import { resolvePushTarget } from "./navigation";
import { openPageWhenSignedIn } from "./shell-actions";
import { NotificationTaps, readPermission } from "./push-rules";
import { PALETTES } from "./theme";
import { webViews } from "./webview-registry";

/** The Android channel the server sends to (app.config.ts `defaultChannel`). */
export const RESERVATIONS_CHANNEL = "reservations";
const INSTALLATION_ID_KEY = "louez.installationId";
/** Readable once the phone is unlocked, never restored to another phone. */
const INSTALLATION_ID_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

let installationId: Promise<string> | null = null;
/** Set once the permission was granted on this installation (readPermission). */
const GRANTED_BEFORE_KEY = "louez.pushGrantedBefore";
let grantedBefore: Promise<boolean> | null = null;

function wasGrantedBefore(): Promise<boolean> {
  grantedBefore ??= SecureStore.getItemAsync(GRANTED_BEFORE_KEY, INSTALLATION_ID_OPTIONS)
    .then((saved) => saved === "1")
    .catch(() => false);
  return grantedBefore;
}

async function rememberGranted(): Promise<void> {
  if (await wasGrantedBefore()) return;
  grantedBefore = Promise.resolve(true);
  await SecureStore.setItemAsync(GRANTED_BEFORE_KEY, "1", INSTALLATION_ID_OPTIONS).catch(() => {});
}

/** A random id kept for the life of the installation (the Keychain may keep it longer on iOS). */
function getInstallationId(): Promise<string> {
  installationId ??= (async () => {
    const saved = await SecureStore.getItemAsync(
      INSTALLATION_ID_KEY,
      INSTALLATION_ID_OPTIONS,
    ).catch(() => null);
    if (saved && /^[a-f0-9-]{36}$/.test(saved)) return saved;
    const created = Crypto.randomUUID().toLowerCase();
    await SecureStore.setItemAsync(INSTALLATION_ID_KEY, created, INSTALLATION_ID_OPTIONS).catch(
      () => {},
    );
    return created;
  })();
  return installationId;
}

/** Android 13+ asks for the permission only once a channel exists. */
export async function ensureNotificationChannel(): Promise<void> {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync(RESERVATIONS_CHANNEL, {
    name: currentStrings().reservations,
    importance: Notifications.AndroidImportance.HIGH,
    lightColor: PALETTES.light.accent,
    showBadge: true,
  });
}

async function pushToken(status: PushPermissionStatus): Promise<string | null> {
  if (status !== "granted" || !EAS_PROJECT_ID) return null;
  // The iOS simulator never gets one.
  if (Platform.OS === "ios" && !Device.isDevice) return null;
  try {
    return (await Notifications.getExpoPushTokenAsync({ projectId: EAS_PROJECT_ID })).data;
  } catch {
    // No FCM / APNs credentials in this build, or no Google Play services.
    return null;
  }
}

async function statusFrom(
  permission: Pick<Notifications.NotificationPermissionsStatus, "status" | "canAskAgain">,
): Promise<NativePushStatus> {
  if (permission.status === "granted") await rememberGranted();
  const status = readPermission(permission, await wasGrantedBefore());
  return {
    status,
    token: await pushToken(status),
    installationId: await getInstallationId(),
    deviceName: Device.modelName ?? null,
  };
}

/** Never prompts. */
export async function getPushStatus(): Promise<NativePushStatus> {
  return statusFrom(await Notifications.getPermissionsAsync());
}

/** Prompts when the system still can; otherwise returns the saved answer. */
export async function requestPushPermission(): Promise<NativePushStatus> {
  await ensureNotificationChannel();
  let permission = await Notifications.getPermissionsAsync();
  if (permission.status !== "granted" && permission.canAskAgain) {
    permission = await Notifications.requestPermissionsAsync();
  }
  return statusFrom(permission);
}

function pageOf(notification: Notifications.Notification) {
  return resolvePushTarget(notification.request.content.data, BACKEND_ORIGIN);
}

/**
 * Shows notifications that arrive while the app is open, tells the pages
 * (`push.received`), and opens the page of a tapped one in its tab (the app
 * was open, in the background, or closed).
 */
export function setUpNotifications(): () => void {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
    }),
  });
  ensureNotificationChannel().catch(() => {});

  const taps = new NotificationTaps(Notifications.DEFAULT_ACTION_IDENTIFIER);
  const open = (response: Notifications.NotificationResponse | null) => {
    if (!response) return;
    const tap = {
      actionIdentifier: response.actionIdentifier,
      notificationId: response.notification.request.identifier,
    };
    if (!taps.take(tap)) return;
    const target = pageOf(response.notification);
    if (target) openPageWhenSignedIn(target.tab, target.path);
  };

  const received = Notifications.addNotificationReceivedListener((notification) => {
    webViews.broadcast({ type: "push.received", url: pageOf(notification)?.path ?? null });
  });
  const tapped = Notifications.addNotificationResponseReceivedListener(open);
  // Cold start: the tap that launched the app.
  Notifications.getLastNotificationResponseAsync()
    .then(open)
    .catch(() => {});

  return () => {
    received.remove();
    tapped.remove();
  };
}
