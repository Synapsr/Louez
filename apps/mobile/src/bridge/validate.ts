/**
 * Strict reading of every message a page sends: exact keys, types, lengths
 * and formats, per message type. A request that fails is refused before any
 * handler runs; a shell signal that fails is dropped. Pure (no React Native
 * import) for `node --test`.
 *
 * Requests accept exactly the keys of the contract. Shell signals accept
 * extra keys (ignored): they only colour and arrange the shell, and a newer
 * page must never turn an older app's tab bar off.
 */
import { parseUrl } from "../url";
import { MAX_CHUNK_BASE64_LENGTH } from "./envelope";
import { isAllowedMimeType, isValidBase64, isValidFilename } from "./file-helpers";
import {
  type HapticStyle,
  LOUEZ_NATIVE_FILE_CHUNK_BYTES,
  LOUEZ_NATIVE_MAX_FILE_BYTES,
  LOUEZ_NATIVE_MAX_PRINT_HTML_LENGTH,
  type NativeRequestParams,
  type NativeRequestType,
  type NativeShellSignalMap,
  type NativeShellSignalType,
} from "./protocol";

export type BridgeRequest = {
  [T in NativeRequestType]: { id: string; type: T; params: NativeRequestParams<T> };
}[NativeRequestType];

export type ShellSignal = {
  [T in NativeShellSignalType]: { type: T; params: NativeShellSignalMap[T] };
}[NativeShellSignalType];

export type BridgeMessage =
  | { kind: "request"; request: BridgeRequest }
  | { kind: "signal"; signal: ShellSignal }
  /** A request that cannot run. Answered with `code` when its id is readable. */
  | { kind: "invalid"; id: string | null; code: "invalid_params" | "unsupported" | "too_large" };

export interface ValidateOptions {
  /**
   * Development builds against a local server only: an exact `http://` origin
   * accepted where an https URL is required. Never set in store builds.
   */
  allowHttpOrigin?: string;
}

type Params = Record<string, unknown>;

const REQUEST_ID = /^[A-Za-z0-9_-]{1,100}$/;
const TRANSFER_ID = /^[a-f0-9]{32}$/;
const LOCALE = /^[A-Za-z]{2,3}(?:[-_][A-Za-z0-9]{1,8}){0,3}$/;
const CSS_COLOR = /^[#a-zA-Z0-9(),.%\s/+-]{1,80}$/;
const HAPTIC_STYLES: readonly HapticStyle[] = [
  "selection",
  "light",
  "medium",
  "heavy",
  "success",
  "warning",
  "error",
];
/** Highest chunk index of the largest file. */
const MAX_CHUNK_INDEX = Math.ceil(LOUEZ_NATIVE_MAX_FILE_BYTES / LOUEZ_NATIVE_FILE_CHUNK_BYTES) - 1;

const isPlainObject = (value: unknown): value is Params =>
  !!value &&
  typeof value === "object" &&
  !Array.isArray(value) &&
  Object.getPrototypeOf(value) === Object.prototype;

/** Only `required` and `optional` keys, every `required` one present. */
function hasExactKeys(
  value: Params,
  required: readonly string[],
  optional: readonly string[] = [],
): boolean {
  return (
    required.every((key) => key in value) &&
    Object.keys(value).every((key) => required.includes(key) || optional.includes(key))
  );
}

const hasKeys = (value: Params, required: readonly string[]) =>
  required.every((key) => key in value);

const isText = (value: unknown, max: number): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= max;

const isIntegerIn = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;

const isHapticStyle = (value: unknown): value is HapticStyle =>
  typeof value === "string" && HAPTIC_STYLES.some((style) => style === value);

/**
 * An https URL (or, in development, a URL of the local server's exact origin)
 * that url.ts reads the way a browser does: no space, control character,
 * backslash, user info, or host a browser would rewrite.
 */
export function isAllowedWebUrl(value: unknown, options: ValidateOptions = {}): value is string {
  if (!isText(value, 2048) || /\s/.test(value)) return false;
  const parsed = parseUrl(value);
  if (!parsed?.hostname) return false;
  if (parsed.scheme === "https") return true;
  const dev = options.allowHttpOrigin?.toLowerCase();
  return !!dev?.startsWith("http://") && parsed.scheme === "http" && parsed.origin === dev;
}

const isTransferId = (value: unknown): value is string =>
  typeof value === "string" && TRANSFER_ID.test(value);

const isOptional = <T>(value: unknown, check: (v: unknown) => v is T): value is T | undefined =>
  value === undefined || check(value);

function readRequest(
  id: string,
  type: string,
  p: Params,
  options: ValidateOptions,
): BridgeRequest | null {
  switch (type) {
    case "haptics":
      return hasExactKeys(p, ["style"]) && isHapticStyle(p.style)
        ? { id, type, params: { style: p.style } }
        : null;

    case "share": {
      if (!hasExactKeys(p, [], ["url", "text", "title"])) return null;
      const { url, text, title } = p;
      if (url === undefined && text === undefined) return null;
      if (!isOptional(url, (v): v is string => isAllowedWebUrl(v, options))) return null;
      if (!isOptional(text, (v): v is string => isText(v, 5000))) return null;
      if (!isOptional(title, (v): v is string => isText(v, 200))) return null;
      return { id, type, params: { url, text, title } };
    }

    case "browser.open": {
      const { url, presentation } = p;
      if (!hasExactKeys(p, ["url", "presentation"]) || !isAllowedWebUrl(url, options)) return null;
      if (presentation !== "inApp" && presentation !== "system") return null;
      return { id, type, params: { url, presentation } };
    }

    case "browser.authSession":
      return hasExactKeys(p, ["url"]) && isAllowedWebUrl(p.url, options)
        ? { id, type, params: { url: p.url } }
        : null;

    case "push.getStatus":
    case "push.requestPermission":
    case "app.openSettings":
      return hasExactKeys(p, []) ? { id, type, params: {} } : null;

    case "file.chunk.start": {
      const { filename, mimeType, totalBytes } = p;
      if (!hasExactKeys(p, ["filename", "mimeType", "totalBytes"])) return null;
      if (!isValidFilename(filename) || !isAllowedMimeType(mimeType)) return null;
      if (!isIntegerIn(totalBytes, 1, LOUEZ_NATIVE_MAX_FILE_BYTES)) return null;
      return { id, type, params: { filename, mimeType, totalBytes } };
    }

    case "file.chunk.append": {
      const { transferId, index, data } = p;
      if (!hasExactKeys(p, ["transferId", "index", "data"]) || !isTransferId(transferId))
        return null;
      if (!isIntegerIn(index, 0, MAX_CHUNK_INDEX) || !isValidBase64(data, MAX_CHUNK_BASE64_LENGTH))
        return null;
      return { id, type, params: { transferId, index, data } };
    }

    case "file.chunk.abort":
      return hasExactKeys(p, ["transferId"]) && isTransferId(p.transferId)
        ? { id, type, params: { transferId: p.transferId } }
        : null;

    case "file.open": {
      const { transferId, mode } = p;
      if (!hasExactKeys(p, ["transferId", "mode"]) || !isTransferId(transferId)) return null;
      if (mode !== "preview" && mode !== "share") return null;
      return { id, type, params: { transferId, mode } };
    }

    case "print": {
      if (hasExactKeys(p, ["transferId"])) {
        return isTransferId(p.transferId)
          ? { id, type, params: { transferId: p.transferId } }
          : null;
      }
      const { html, title } = p;
      if (
        !hasExactKeys(p, ["html"], ["title"]) ||
        !isText(html, LOUEZ_NATIVE_MAX_PRINT_HTML_LENGTH)
      )
        return null;
      if (!isOptional(title, (v): v is string => isText(v, 200))) return null;
      return { id, type, params: title === undefined ? { html } : { html, title } };
    }

    default:
      return null;
  }
}

const KNOWN_REQUESTS: ReadonlySet<string> = new Set<NativeRequestType>([
  "haptics",
  "share",
  "browser.open",
  "browser.authSession",
  "push.getStatus",
  "push.requestPermission",
  "app.openSettings",
  "file.chunk.start",
  "file.chunk.append",
  "file.chunk.abort",
  "file.open",
  "print",
]);

const isNullableId = (value: unknown): value is string | null =>
  value === null || (typeof value === "string" && value.length > 0 && value.length <= 128);

function readSignal(type: string, p: Params, options: ValidateOptions): ShellSignal | null {
  switch (type) {
    case "page": {
      const keys = [
        "path",
        "title",
        "signedIn",
        "userId",
        "storeId",
        "storeUrl",
        "theme",
        "locale",
        "background",
      ];
      if (!hasKeys(p, keys)) return null;
      const { path, title, signedIn, userId, storeId, storeUrl, theme, locale, background } = p;
      if (
        !isText(path, 2048) ||
        !path.startsWith("/") ||
        typeof title !== "string" ||
        title.length > 500
      )
        return null;
      if (typeof signedIn !== "boolean" || !isNullableId(userId) || !isNullableId(storeId))
        return null;
      if (storeUrl !== null && !isAllowedWebUrl(storeUrl, options)) return null;
      if (theme !== "light" && theme !== "dark") return null;
      if (typeof locale !== "string" || !LOCALE.test(locale)) return null;
      if (typeof background !== "string" || !CSS_COLOR.test(background)) return null;
      return {
        type,
        params: { path, title, signedIn, userId, storeId, storeUrl, theme, locale, background },
      };
    }
    case "chrome":
      return typeof p.tabBarHidden === "boolean"
        ? { type, params: { tabBarHidden: p.tabBarHidden } }
        : null;
    case "overlay":
      return typeof p.open === "boolean" ? { type, params: { open: p.open } } : null;
    case "scroll":
      return typeof p.atTop === "boolean" ? { type, params: { atTop: p.atTop } } : null;
    case "badge":
    case "appBadge":
      return isIntegerIn(p.pendingReservations, 0, 99_999)
        ? { type, params: { pendingReservations: p.pendingReservations } }
        : null;
    default:
      return null;
  }
}

/**
 * Reads the message inside an envelope (already opened). Null for anything
 * that is neither a request nor a shell signal: it is ignored.
 */
export function readBridgeMessage(
  body: string,
  options: ValidateOptions = {},
): BridgeMessage | null {
  let value: unknown;
  try {
    value = JSON.parse(body);
  } catch {
    return null;
  }
  if (!isPlainObject(value)) return null;

  if (value.channel === "louez-shell") {
    if (typeof value.type !== "string" || !isPlainObject(value.params)) return null;
    const signal = readSignal(value.type, value.params, options);
    return signal ? { kind: "signal", signal } : null;
  }

  if (value.channel !== "louez") return null;
  const id = typeof value.id === "string" && REQUEST_ID.test(value.id) ? value.id : null;
  if (
    !id ||
    typeof value.type !== "string" ||
    !hasExactKeys(value, ["channel", "id", "type", "params"])
  ) {
    return { kind: "invalid", id, code: "invalid_params" };
  }
  // Unknown type: `unsupported`, so a newer page falls back to the web.
  if (!KNOWN_REQUESTS.has(value.type)) return { kind: "invalid", id, code: "unsupported" };
  if (
    value.type === "print" &&
    isPlainObject(value.params) &&
    typeof value.params.html === "string" &&
    value.params.html.length > LOUEZ_NATIVE_MAX_PRINT_HTML_LENGTH
  ) {
    return { kind: "invalid", id, code: "too_large" };
  }
  const request = isPlainObject(value.params)
    ? readRequest(id, value.type, value.params, options)
    : null;
  return request ? { kind: "request", request } : { kind: "invalid", id, code: "invalid_params" };
}
