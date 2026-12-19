import type { NativePlatform, NativePushStatus } from "@/lib/native/protocol";

/**
 * The app's push token on the server (orpc.dashboard.notifications.*NativePush):
 * what to send, and when to send it again. Never prompts: the permission is
 * only asked from the push primer or the notification settings.
 */

type KeyValueStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** Turned off on this phone from the settings: no quiet re-registration until turned on again. */
export const NATIVE_PUSH_OFF_KEY = "louez:native-push:off";
const SYNCED_KEY_PREFIX = "louez:native-push:synced:";
/** A granted token is sent again at most once a day per store. */
export const NATIVE_PUSH_RESYNC_MS = 24 * 60 * 60 * 1000;

function read(storage: KeyValueStorage, key: string): string | null {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function write(storage: KeyValueStorage, key: string, value: string | null): void {
  try {
    if (value === null) storage.removeItem(key);
    else storage.setItem(key, value);
  } catch {
    // Private mode or storage off: the next start sends the token again.
  }
}

export function isNativePushTurnedOff(storage: KeyValueStorage): boolean {
  return read(storage, NATIVE_PUSH_OFF_KEY) === "1";
}

export function setNativePushTurnedOff(storage: KeyValueStorage, off: boolean): void {
  write(storage, NATIVE_PUSH_OFF_KEY, off ? "1" : null);
}

/** Whether this store's registration of `token` is missing or older than a day. */
export function shouldResyncNativePush({
  storage,
  storeId,
  token,
  now,
}: {
  storage: KeyValueStorage;
  storeId: string;
  token: string;
  now: number;
}): boolean {
  const raw = read(storage, `${SYNCED_KEY_PREFIX}${storeId}`);
  if (!raw) return true;
  // `<sent at>:<token>`
  const separator = raw.indexOf(":");
  const at = Number(raw.slice(0, separator));
  const syncedToken = raw.slice(separator + 1);
  return syncedToken !== token || !Number.isFinite(at) || now - at >= NATIVE_PUSH_RESYNC_MS;
}

export function markNativePushSynced({
  storage,
  storeId,
  token,
  now,
}: {
  storage: KeyValueStorage;
  storeId: string;
  token: string;
  now: number;
}): void {
  write(storage, `${SYNCED_KEY_PREFIX}${storeId}`, `${now}:${token}`);
}

/** What registerNativePush takes, or null while the phone has no token (not granted). */
export function nativePushRegistration(
  status: NativePushStatus,
  app: { platform: NativePlatform; appVersion: string; locale: string },
) {
  if (status.status !== "granted" || !status.token) return null;
  return {
    token: status.token,
    installationId: status.installationId,
    platform: app.platform,
    deviceName: status.deviceName,
    appVersion: app.appVersion.slice(0, 32),
    locale: app.locale.slice(0, 16),
  };
}

/** After a sign-out the next account starts fresh on this phone: its own token sync, its own choice. */
export function forgetNativePushRecords(
  storage: KeyValueStorage & Pick<Storage, "length" | "key">,
): void {
  try {
    const keys: string[] = [];
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (key?.startsWith(SYNCED_KEY_PREFIX)) keys.push(key);
    }
    for (const key of keys) storage.removeItem(key);
    storage.removeItem(NATIVE_PUSH_OFF_KEY);
  } catch {
    // Storage off: nothing was recorded either.
  }
}
