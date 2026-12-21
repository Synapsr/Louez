import {
  NativeBridgeError,
  isInNativeApp,
  isNativeUnavailable,
  nativeRequest,
  supportsNativeRequest,
} from "@/lib/native/bridge";
import { HapticQueue } from "@/lib/native/haptic-pace";
import { normalizeMimeType, openFileInApp, transferFileToApp } from "@/lib/native/file-transfer";
import { buildPrintableHtml, fitsNativePrint } from "@/lib/native/print-html";
import {
  type HapticStyle,
  type NativeFileMode,
  type NativePushStatus,
  isNativeDownloadPath,
} from "@/lib/native/protocol";

/**
 * The phone's abilities, each behind one function with a browser fallback:
 * inside the Louez app they go through the bridge, in a browser they do what
 * the web always did. A component calls the function and never branches on
 * the platform itself.
 */

// ─── Haptics ────────────────────────────────────────────────────────────────

const hapticQueue = new HapticQueue({
  now: () => performance.now(),
  setTimer: (run, ms) => setTimeout(run, ms),
  clearTimer: (timer) => clearTimeout(timer),
  send: (style) => {
    nativeRequest("haptics", { style }).catch(() => null);
  },
});

/**
 * A tap of the phone's haptic engine. Nothing in a browser. Never waits: a
 * haptic right after another is sent a little later, in its turn, instead of
 * being dropped by the app (lib/native/haptic-pace.ts), so a switch tapped
 * just after another, or the success toast right after the primary button's
 * tick, still plays.
 */
export function haptic(style: HapticStyle): void {
  if (!supportsNativeRequest("haptics")) return;
  hapticQueue.push(style);
}

/** Drops the haptics still waiting their turn: the page's bridge unmounts. */
export function cancelPendingHaptics(): void {
  hapticQueue.clear();
}

// ─── Share ──────────────────────────────────────────────────────────────────

export type ShareOutcome = "shared" | "dismissed" | "unsupported";

async function share(params: {
  url?: string;
  text?: string;
  title?: string;
}): Promise<ShareOutcome> {
  if (supportsNativeRequest("share")) {
    try {
      const { shared } = await nativeRequest("share", params);
      return shared ? "shared" : "dismissed";
    } catch (error) {
      if (!isNativeUnavailable(error)) return "dismissed";
    }
  }
  if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
    try {
      await navigator.share(params);
      return "shared";
    } catch {
      return "dismissed";
    }
  }
  return "unsupported";
}

/** The system share sheet for a link. `unsupported`: the caller offers its own way (copy). */
export function shareLink(params: { url: string; title?: string; text?: string }) {
  return share(params);
}

/** The system share sheet for a text. */
export function shareText(params: { text: string; title?: string }) {
  return share(params);
}

// ─── Links ──────────────────────────────────────────────────────────────────

let browserWindowOpen: typeof window.open | null = null;

/**
 * Remembers the browser's own `window.open` before the app mode routes it
 * (components/native/use-native-link-routing.ts), so the fallbacks below never
 * call themselves back.
 */
export function rememberBrowserWindowOpen(open: typeof window.open): void {
  browserWindowOpen ??= open;
}

const openInBrowser = (url: string) =>
  (browserWindowOpen ?? window.open).call(window, url, "_blank", "noopener,noreferrer");

/** A page outside the dashboard: the in-app browser in the app, a new tab on the web. */
export async function openExternal(url: string): Promise<void> {
  if (supportsNativeRequest("browser.open")) {
    try {
      await nativeRequest("browser.open", { url, presentation: "inApp" });
      return;
    } catch (error) {
      if (!isNativeUnavailable(error)) return;
    }
  }
  openInBrowser(url);
}

export type AuthSessionOutcome = "completed" | "cancelled" | "failed" | "left";

/**
 * A flow that leaves the dashboard and comes back (Stripe Connect). In the
 * app: a system browser session ending on /api/native/return, after which the
 * app loads the return page itself (`completed`) or the person closed it
 * (`cancelled`). On the web: the page goes there (`left`).
 *
 * In the app the flow never runs in the WebView or the in-app browser, where
 * its way back to the app would be lost: a session the app refused or could
 * not run is `failed`, for the caller to offer a retry (hooks/use-auth-session.ts).
 */
export async function startAuthSession(url: string): Promise<AuthSessionOutcome> {
  if (supportsNativeRequest("browser.authSession")) {
    try {
      const { type } = await nativeRequest("browser.authSession", { url });
      return type === "success" ? "completed" : "cancelled";
    } catch (error) {
      if (error instanceof NativeBridgeError && error.code === "cancelled") return "cancelled";
      return "failed";
    }
  }
  if (isInNativeApp()) return "failed";
  window.location.href = url;
  return "left";
}

// ─── Push ───────────────────────────────────────────────────────────────────

/** The app's notification permission and token, or null in a browser. Never prompts. */
export async function pushStatus(): Promise<NativePushStatus | null> {
  if (!supportsNativeRequest("push.getStatus")) return null;
  try {
    return await nativeRequest("push.getStatus", {});
  } catch {
    return null;
  }
}

/** Asks the phone's permission (once; afterwards the saved answer). Null in a browser. */
export async function requestPush(): Promise<NativePushStatus | null> {
  if (!supportsNativeRequest("push.requestPermission")) return null;
  try {
    return await nativeRequest("push.requestPermission", {});
  } catch {
    return null;
  }
}

/** This app's page in the phone's settings. False in a browser. */
export async function openAppSettings(): Promise<boolean> {
  if (!supportsNativeRequest("app.openSettings")) return false;
  try {
    const { opened } = await nativeRequest("app.openSettings", {});
    return opened;
  } catch {
    return false;
  }
}

// ─── Files ──────────────────────────────────────────────────────────────────

const canHandFilesToApp = () =>
  supportsNativeRequest("file.chunk.start") && supportsNativeRequest("file.open");

/** PDFs open in the preview (print and share are there too); anything else in the share sheet. */
export function defaultFileMode(mimeType: string): NativeFileMode {
  return normalizeMimeType(mimeType) === "application/pdf" ? "preview" : "share";
}

/** The file name a download answer gives, or `fallback`. */
export function filenameFromResponse(response: Response, fallback: string): string {
  const disposition = response.headers.get("content-disposition");
  const encoded = disposition?.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  if (encoded) {
    try {
      return decodeURIComponent(encoded);
    } catch {
      return encoded;
    }
  }
  return disposition?.match(/filename="?([^";]+)"?/i)?.[1] ?? fallback;
}

const lastPathSegment = (url: URL) =>
  decodeURIComponent(url.pathname.split("/").filter(Boolean).pop() ?? "") || "document";

/** True for an address of this origin that the app may ask the page to fetch. */
export function isSameOriginDownloadUrl(rawUrl: string, origin: string): boolean {
  try {
    const url = new URL(rawUrl, origin);
    return url.origin === origin && isNativeDownloadPath(url.pathname);
  } catch {
    return false;
  }
}

/** Marks an anchor the app mode's link routing lets through (use-native-link-routing.ts). */
export const NATIVE_LINK_PASS_ATTRIBUTE = "data-native-pass";

function saveInBrowser(href: string, filename: string | undefined) {
  const link = document.createElement("a");
  link.setAttribute(NATIVE_LINK_PASS_ATTRIBUTE, "");
  link.href = href;
  if (filename) link.download = filename;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
}

/** Fetches a same-origin file with the page's cookies. */
async function fetchSameOrigin(url: URL): Promise<{ blob: Blob; filename: string }> {
  const response = await fetch(url, { credentials: "same-origin" });
  // A redirect may only end on this origin: the bytes never come from elsewhere.
  if (!response.ok || new URL(response.url || url.href).origin !== window.location.origin) {
    throw new NativeBridgeError("failed", `Download failed (${response.status})`);
  }
  return {
    blob: await response.blob(),
    filename: filenameFromResponse(response, lastPathSegment(url)),
  };
}

/**
 * Hands a file to the person: in the app, the native preview or share sheet;
 * in a browser, the usual download. `source` is a same-origin address (fetched
 * with the page's cookies) or bytes already in the page. Throws when the app
 * could not take it, so the caller can say so (navigating to a download path
 * inside the app would only come back here).
 */
export async function downloadFile(
  source: string | Blob,
  filename?: string,
  mode?: NativeFileMode,
): Promise<void> {
  if (typeof source === "string") {
    const url = new URL(source, window.location.href);
    if (url.origin !== window.location.origin) {
      await openExternal(url.href);
      return;
    }
    if (!canHandFilesToApp()) {
      saveInBrowser(url.href, filename);
      return;
    }
    const file = await fetchSameOrigin(url);
    const name = filename ?? file.filename;
    await openFileInApp(file.blob, name, mode ?? defaultFileMode(file.blob.type));
    return;
  }

  const name = filename ?? "document";
  if (canHandFilesToApp()) {
    await openFileInApp(source, name, mode ?? defaultFileMode(source.type));
    return;
  }
  const objectUrl = URL.createObjectURL(source);
  saveInBrowser(objectUrl, name);
  // Revoked once the browser started the download, not before.
  setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
}

/** The share sheet for bytes of the page (an image, a CSV): Photos, Files, Messages… */
export function shareFile(blob: Blob, filename: string): Promise<void> {
  return downloadFile(blob, filename, "share");
}

// ─── Print ──────────────────────────────────────────────────────────────────

/**
 * Prints: in the app, a PDF the page has, or else this page rendered by the
 * app from a self-contained copy; in a browser, the print dialog. Throws when
 * the app could not print, so the caller can say so.
 */
export async function printDocument(options: { pdf?: Blob; title?: string } = {}): Promise<void> {
  if (supportsNativeRequest("print")) {
    try {
      if (options.pdf && supportsNativeRequest("file.chunk.start")) {
        const transferId = await transferFileToApp(
          options.pdf,
          `${options.title ?? "document"}.pdf`,
        );
        await nativeRequest("print", { transferId });
        return;
      }
      const html = buildPrintableHtml();
      // The app would refuse it unread: said here, with the reason.
      if (!fitsNativePrint(html)) {
        throw new NativeBridgeError("too_large", "The page is too large to print in the app");
      }
      await nativeRequest("print", { html, title: options.title });
      return;
    } catch (error) {
      // The person closed the print sheet: nothing to say.
      if (error instanceof NativeBridgeError && error.code === "cancelled") return;
      if (!isNativeUnavailable(error)) throw error;
    }
  }
  window.print();
}
