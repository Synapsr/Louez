import { z } from "zod";

import type { NativePlatform, NativePushStatus } from "@/lib/native/protocol";

/**
 * The app's push token on the server (orpc.dashboard.notifications.*NativePush),
 * as this phone remembers it: what the server confirmed, for which account
 * and session, and when to send it again. Never prompts: the permission is
 * only asked from the push primer or the notification settings.
 */

type KeyValueStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** Turned off on this phone from the settings: no quiet re-registration until turned on again. */
export const NATIVE_PUSH_OFF_KEY = "louez:native-push:off";
/** The registration the server confirmed last (`NativePushRecord`, JSON). */
const REGISTRATION_KEY = "louez:native-push:registration";
/** An installation whose removal the server has not confirmed yet: sent again later. */
const REVOCATION_KEY = "louez:native-push:revocation";
/** Earlier, per-store records: removed when seen. */
const LEGACY_SYNCED_KEY_PREFIX = "louez:native-push:synced:";
/** A confirmed registration is sent again at most once a day. */
export const NATIVE_PUSH_RESYNC_MS = 24 * 60 * 60 * 1000;
/** Said on `window` when the confirmed registration changes. */
export const NATIVE_PUSH_RECORD_EVENT = "louez:native-push-record";

/** Who the registration is for: a new account or a new session registers again. */
export interface NativePushIdentity {
  userId: string;
  /** Changes with the sign-in session, whose end removes the registration on the server. */
  sessionKey: string;
}

const recordSchema = z.object({
  userId: z.string(),
  sessionKey: z.string(),
  installationId: z.string(),
  token: z.string(),
  at: z.number(),
});

type NativePushRecord = z.infer<typeof recordSchema>;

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

function announce(): void {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(NATIVE_PUSH_RECORD_EVENT));
}

function parseRecord(raw: string | null): NativePushRecord | null {
  if (!raw) return null;
  try {
    const record = recordSchema.safeParse(JSON.parse(raw));
    return record.success ? record.data : null;
  } catch {
    return null;
  }
}

const readRecord = (storage: KeyValueStorage) => parseRecord(read(storage, REGISTRATION_KEY));

/** The raw record, for a component that re-reads it when it changes (`NATIVE_PUSH_RECORD_EVENT`). */
export function nativePushRecordSnapshot(storage: KeyValueStorage): string | null {
  return read(storage, REGISTRATION_KEY);
}

/** Calls `listener` whenever the confirmed registration changes on this page. */
export function subscribeNativePushRecord(listener: () => void): () => void {
  window.addEventListener(NATIVE_PUSH_RECORD_EVENT, listener);
  return () => window.removeEventListener(NATIVE_PUSH_RECORD_EVENT, listener);
}

export function isNativePushTurnedOff(storage: KeyValueStorage): boolean {
  return read(storage, NATIVE_PUSH_OFF_KEY) === "1";
}

export function setNativePushTurnedOff(storage: KeyValueStorage, off: boolean): void {
  write(storage, NATIVE_PUSH_OFF_KEY, off ? "1" : null);
}

type Registration = NativePushIdentity & { installationId: string; token: string };

const sameRegistration = (record: NativePushRecord | null, registration: Registration) =>
  record !== null &&
  record.userId === registration.userId &&
  record.sessionKey === registration.sessionKey &&
  record.installationId === registration.installationId &&
  record.token === registration.token;

/** Whether a record (`nativePushRecordSnapshot`) is the server's confirmation of this registration. */
export function isNativePushRecordFor(
  snapshot: string | null,
  registration: Registration,
): boolean {
  return sameRegistration(parseRecord(snapshot), registration);
}

/**
 * Whether the token must be sent: never confirmed for this account, session,
 * installation and token, or confirmed more than a day ago.
 */
export function shouldRegisterNativePush(
  storage: KeyValueStorage,
  registration: Registration,
  now: number,
): boolean {
  const record = readRecord(storage);
  if (!record || !sameRegistration(record, registration)) return true;
  return now - record.at >= NATIVE_PUSH_RESYNC_MS;
}

/** The server confirmed the registration: a removal still pending for it is moot. */
export function markNativePushRegistered(
  storage: KeyValueStorage,
  registration: Registration,
  now: number,
): void {
  const record: NativePushRecord = { ...registration, at: now };
  write(storage, REGISTRATION_KEY, JSON.stringify(record));
  write(storage, REVOCATION_KEY, null);
  announce();
}

/** The installation the server last confirmed, to remove it without asking the phone. */
export function registeredInstallationId(storage: KeyValueStorage): string | null {
  return readRecord(storage)?.installationId ?? null;
}

/** The server confirmed the removal, or will never be asked: the record goes. */
export function clearNativePushRegistration(storage: KeyValueStorage): void {
  write(storage, REGISTRATION_KEY, null);
  write(storage, REVOCATION_KEY, null);
  announce();
}

/** A removal the server did not confirm: sent again at the next start or return to the app. */
export function markNativePushRevocationPending(
  storage: KeyValueStorage,
  installationId: string,
): void {
  write(storage, REGISTRATION_KEY, null);
  write(storage, REVOCATION_KEY, installationId);
  announce();
}

export function pendingNativePushRevocation(storage: KeyValueStorage): string | null {
  return read(storage, REVOCATION_KEY);
}

/**
 * The phone's settings deny notifications for good: the installation the
 * server may still hold for this phone, now marked for removal, or null when
 * there is none. Unlike turning push off in the app, the phone registers again
 * by itself once the settings allow notifications.
 */
export function revokeNativePushOnDenial(storage: KeyValueStorage): string | null {
  const installationId = registeredInstallationId(storage) ?? pendingNativePushRevocation(storage);
  if (installationId) markNativePushRevocationPending(storage, installationId);
  return installationId;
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

/** After a sign-out the next account starts fresh on this phone: its own registration, its own choice. */
export function forgetNativePushRecords(
  storage: KeyValueStorage & Pick<Storage, "length" | "key">,
): void {
  try {
    const keys: string[] = [];
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (key?.startsWith(LEGACY_SYNCED_KEY_PREFIX)) keys.push(key);
    }
    for (const key of keys) storage.removeItem(key);
    storage.removeItem(REGISTRATION_KEY);
    storage.removeItem(REVOCATION_KEY);
    storage.removeItem(NATIVE_PUSH_OFF_KEY);
  } catch {
    // Storage off: nothing was recorded either.
  }
  announce();
}

/**
 * Once a sign-out's outcome is known. Signed out: the next account starts
 * fresh (`forgetNativePushRecords`). Still signed in: the user's choices stay,
 * "turned off" first; only a registration the server confirmed removing is
 * forgotten, so the next start sends it again.
 */
export function settleNativePushRecords(
  storage: KeyValueStorage & Pick<Storage, "length" | "key">,
  outcome: { signedOut: boolean; removedOnServer: boolean },
): void {
  if (outcome.signedOut) forgetNativePushRecords(storage);
  else if (outcome.removedOnServer) clearNativePushRegistration(storage);
}
