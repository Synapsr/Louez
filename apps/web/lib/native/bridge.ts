import {
  LOUEZ_NATIVE_EVENT,
  type LouezNativeGlobal,
  NATIVE_REQUEST_SINCE,
  type NativeErrorCode,
  type NativeRequestMessage,
  type NativeRequestParams,
  type NativeRequestResult,
  type NativeRequestType,
  type NativeShellSignalMap,
  type NativeShellSignalMessage,
  type NativeShellSignalType,
  type NativeToWebMessage,
  parseLouezAppUserAgent,
} from "@/lib/native/protocol";

/**
 * Low-level transport to the Louez native app (lib/native/protocol.ts).
 * Components never call it directly: they use lib/native/capabilities.ts,
 * which falls back to the browser's own behaviour when the app cannot answer.
 */

declare global {
  interface Window {
    LouezNative?: LouezNativeGlobal;
  }
}

/** Errors of the protocol, plus the transport's own: no app, no acknowledgement, no answer. */
export type NativeBridgeErrorCode = NativeErrorCode | "unavailable" | "not_accepted" | "timeout";

export class NativeBridgeError extends Error {
  readonly code: NativeBridgeErrorCode;

  constructor(code: NativeBridgeErrorCode, message: string) {
    super(message);
    this.name = "NativeBridgeError";
    this.code = code;
  }
}

/** The app is absent, too old, or did not take the request: use the web behaviour. */
export function isNativeUnavailable(error: unknown): boolean {
  return (
    error instanceof NativeBridgeError &&
    (error.code === "unavailable" || error.code === "unsupported" || error.code === "not_accepted")
  );
}

/** True when the page runs inside the app and the app injected its bridge. */
export function hasNativeBridge(): boolean {
  return typeof window !== "undefined" && typeof window.LouezNative?.postMessage === "function";
}

/**
 * True inside the Louez app, its bridge installed or not (a page where the
 * app could not install it still says so in its User-Agent).
 */
export function isInNativeApp(): boolean {
  if (hasNativeBridge()) return true;
  return typeof navigator !== "undefined" && parseLouezAppUserAgent(navigator.userAgent) !== null;
}

/** The protocol version the app announces, or null in a browser. */
export function nativeProtocolVersion(): number | null {
  if (!hasNativeBridge()) return null;
  const version = window.LouezNative?.protocolVersion;
  return typeof version === "number" && Number.isFinite(version) ? version : null;
}

/** Whether the app on this phone knows the request (its protocol is recent enough). */
export function supportsNativeRequest(type: NativeRequestType): boolean {
  const version = nativeProtocolVersion();
  return version !== null && version >= NATIVE_REQUEST_SINCE[type];
}

/** The app acknowledges every request at once; without it, the web takes over. */
export const NATIVE_ACCEPT_TIMEOUT_MS = 3_000;

/**
 * How long a request may run once accepted. Requests that wait on the person
 * (a share sheet, a permission prompt, a browser session) get minutes.
 */
export const NATIVE_REQUEST_TIMEOUT_MS: Record<NativeRequestType, number> = {
  haptics: 3_000,
  share: 10 * 60_000,
  "browser.open": 30_000,
  "browser.authSession": 30 * 60_000,
  "push.getStatus": 10_000,
  "push.requestPermission": 5 * 60_000,
  "app.openSettings": 30_000,
  "file.chunk.start": 15_000,
  "file.chunk.append": 30_000,
  "file.chunk.abort": 10_000,
  "file.open": 10 * 60_000,
  print: 10 * 60_000,
};

/** App → web messages that are not answers to a request. */
export type NativeAppEvent = Exclude<
  NativeToWebMessage,
  { type: "accepted" } | { type: "response" }
>;

interface PendingRequest {
  type: NativeRequestType;
  timeoutMs: number;
  timer: ReturnType<typeof setTimeout>;
  resolve: (value: unknown) => void;
  reject: (error: NativeBridgeError) => void;
}

const pending = new Map<string, PendingRequest>();
const eventListeners = new Set<(event: NativeAppEvent) => void>();
let listening = false;
let counter = 0;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const ERROR_CODES: ReadonlySet<string> = new Set([
  "invalid_params",
  "unsupported",
  "permission_denied",
  "cancelled",
  "too_large",
  "not_allowed",
  "failed",
] satisfies NativeErrorCode[]);

const isNativeErrorCode = (value: unknown): value is NativeErrorCode =>
  typeof value === "string" && ERROR_CODES.has(value);

const APP_EVENT_TYPES: ReadonlySet<string> = new Set([
  "tab.reselected",
  "overlay.close",
  "app.foreground",
  "push.received",
  "file.download",
]);

function isAppEvent(message: Record<string, unknown>): message is NativeAppEvent {
  return typeof message.type === "string" && APP_EVENT_TYPES.has(message.type);
}

function settle(id: string, message: Record<string, unknown>) {
  const entry = pending.get(id);
  if (!entry) return;
  pending.delete(id);
  clearTimeout(entry.timer);
  if (message.ok === true) {
    entry.resolve(message.result);
    return;
  }
  const error = isRecord(message.error) ? message.error : {};
  entry.reject(
    new NativeBridgeError(
      isNativeErrorCode(error.code) ? error.code : "failed",
      typeof error.message === "string" ? error.message : `${entry.type} failed`,
    ),
  );
}

function handleMessage(event: Event) {
  const message: unknown = event instanceof CustomEvent ? event.detail : null;
  if (!isRecord(message)) return;

  if (message.type === "accepted" && typeof message.id === "string") {
    const entry = pending.get(message.id);
    if (!entry) return;
    // Accepted: the request now has its own, longer deadline.
    clearTimeout(entry.timer);
    const id = message.id;
    entry.timer = setTimeout(
      () => fail(id, "timeout", `${entry.type}: no answer from the app`),
      entry.timeoutMs,
    );
    return;
  }

  if (message.type === "response" && typeof message.id === "string") {
    settle(message.id, message);
    return;
  }

  if (isAppEvent(message)) {
    for (const listener of eventListeners) {
      try {
        listener(message);
      } catch {
        // One listener's failure never stops the others.
      }
    }
  }
}

function fail(id: string, code: NativeBridgeErrorCode, reason: string) {
  const entry = pending.get(id);
  if (!entry) return;
  pending.delete(id);
  clearTimeout(entry.timer);
  entry.reject(new NativeBridgeError(code, reason));
}

function ensureListener() {
  if (listening || typeof window === "undefined") return;
  window.addEventListener(LOUEZ_NATIVE_EVENT, handleMessage);
  listening = true;
}

function post(message: NativeRequestMessage | NativeShellSignalMessage): void {
  window.LouezNative?.postMessage(JSON.stringify(message));
}

export interface NativeRequestOptions {
  /** Time for the app's `accepted` acknowledgement (default NATIVE_ACCEPT_TIMEOUT_MS). */
  acceptTimeoutMs?: number;
  /** Time for the answer once accepted (default NATIVE_REQUEST_TIMEOUT_MS[type]). */
  timeoutMs?: number;
}

/**
 * Sends a request to the app and resolves with its result. Rejects with a
 * NativeBridgeError: `unavailable` (no app, or too old for this request),
 * `not_accepted` (no acknowledgement in time), `timeout`, or the app's own code.
 */
export function nativeRequest<T extends NativeRequestType>(
  type: T,
  params: NativeRequestParams<T>,
  {
    acceptTimeoutMs = NATIVE_ACCEPT_TIMEOUT_MS,
    timeoutMs = NATIVE_REQUEST_TIMEOUT_MS[type],
  }: NativeRequestOptions = {},
): Promise<NativeRequestResult<T>> {
  if (!supportsNativeRequest(type)) {
    return Promise.reject(new NativeBridgeError("unavailable", `${type}: not available here`));
  }
  ensureListener();
  counter += 1;
  const id = `${Date.now().toString(36)}-${counter.toString(36)}`;

  return new Promise<NativeRequestResult<T>>((resolve, reject) => {
    pending.set(id, {
      type,
      timeoutMs,
      timer: setTimeout(
        () => fail(id, "not_accepted", `${type}: not accepted by the app`),
        acceptTimeoutMs,
      ),
      // The app answers with the result of this request's type (protocol.ts).
      resolve: resolve as (value: unknown) => void,
      reject,
    });
    try {
      post({ channel: "louez", id, type, params });
    } catch (error) {
      fail(id, "failed", error instanceof Error ? error.message : "postMessage failed");
    }
  });
}

/** A shell signal (protocol.ts): fire and forget, ignored in a browser. */
export function sendShellSignal<T extends NativeShellSignalType>(
  type: T,
  params: NativeShellSignalMap[T],
): void {
  if (!hasNativeBridge()) return;
  try {
    post({ channel: "louez-shell", type, params });
  } catch {
    // A signal is a hint: losing one is harmless, the next one carries the state.
  }
}

/** Listens to the app's events (tab re-tap, back on an overlay, foreground, push, download). */
export function subscribeNativeEvents(listener: (event: NativeAppEvent) => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  ensureListener();
  eventListeners.add(listener);
  return () => {
    eventListeners.delete(listener);
  };
}
