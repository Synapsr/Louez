/**
 * Runs each request a page sends, once validate.ts accepted it. Every handler
 * answers with the contract's result or an error code; none throws.
 */
import * as Crypto from "expo-crypto";
import * as WebBrowser from "expo-web-browser";
import { AccessibilityInfo, AppState, Linking, Platform, Share } from "react-native";

import { BACKEND_ORIGIN } from "../config";
import { playHaptic } from "../haptics";
import { readReturnPath } from "../navigation";
import { getPushStatus, requestPushPermission } from "../push";
import { onSessionEnd, openInAppBrowser } from "../shell-actions";
import { parseUrl } from "../url";
import { FileCleanup } from "./file-cleanup";
import { sanitizePrintHtml } from "./print-html";
import {
  type FileFlow,
  MODAL_REQUESTS,
  RequestLimits,
  type TouchClock,
  touchAllows,
} from "./request-gate";
import {
  appendToTransferFile,
  clearTransferFiles,
  createTransferFile,
  deleteRenderedFile,
  deleteTransferFile,
  previewTransferFile,
  printHtml,
  printTransferFile,
  shareTransferFile,
} from "./files";
import {
  LOUEZ_NATIVE_RETURN_URL_PREFIX,
  NATIVE_PURCHASE_HOSTS,
  type NativeErrorCode,
  type NativeRequestParams,
} from "./protocol";
import { type Transfer, TransferBook } from "./transfers";
import type { BridgeRequest } from "./validate";

export type RequestOutcome =
  | { ok: true; result: unknown }
  | { ok: false; code: NativeErrorCode; message: string };

export interface RequestContext {
  /** The calling WebView (one mount of it): transfers belong to it. */
  owner: string;
  /** Loads a dashboard page in the calling WebView. */
  openPage(path: string): void;
  /** Real touches on the calling WebView. */
  touches: TouchClock;
}

const done = (result: unknown): RequestOutcome => ({ ok: true, result });
const failed = (code: NativeErrorCode, message: string): RequestOutcome => ({
  ok: false,
  code,
  message,
});

/** Sites a system browser session may start on: the dashboard, and Stripe's account onboarding. */
const AUTH_SESSION_HOSTS: ReadonlySet<string> = new Set(["connect.stripe.com"]);
const PURCHASE_HOSTS: ReadonlySet<string> = new Set(NATIVE_PURCHASE_HOSTS);

export const transfers = new TransferBook({
  createId: () => Crypto.randomUUID().replace(/-/g, "").toLowerCase(),
});

/** One sheet, dialog or browser at a time; haptics at a human pace (request-gate.ts). */
const limits = new RequestLimits();

/** A screen reader activates the page without touches: the page's own check stays then. */
let screenReaderOn = false;
AccessibilityInfo.isScreenReaderEnabled()
  .then((enabled) => {
    screenReaderOn = enabled;
  })
  .catch(() => {});
AccessibilityInfo.addEventListener("screenReaderChanged", (enabled) => {
  screenReaderOn = enabled;
});

export const isScreenReaderOn = (): boolean => screenReaderOn;

/** Files shown, shared or printed: deleted once nothing reads them (file-cleanup.ts). */
const fileCleanup = new FileCleanup<Transfer>({
  remove: deleteTransferFile,
  isAppActive: () => AppState.currentState === "active",
  setTimer: (run, ms) => setTimeout(run, ms),
});

/** Pages Android printed, rendered to a PDF (files.ts `printHtml`): the same. */
const renderedCleanup = new FileCleanup<string>({
  remove: deleteRenderedFile,
  isAppActive: () => AppState.currentState === "active",
  setTimer: (run, ms) => setTimeout(run, ms),
});

// Android: back in front, the viewer or the share target is done with the file.
if (Platform.OS === "android") {
  AppState.addEventListener("change", (state) => {
    if (state !== "active") return;
    fileCleanup.flush();
    renderedCleanup.flush();
  });
}

/** Drops what a WebView left behind (unmounted, or a new document). */
export function dropTransfersOf(owner: string): void {
  for (const transfer of transfers.removeOwner(owner)) deleteTransferFile(transfer);
}

/**
 * Deletes every file the pages handed over, whatever its state: for the
 * shell to call when the session ends (sign-out).
 */
export function clearAllTransfers(): void {
  transfers.removeAll();
  fileCleanup.flush();
  renderedCleanup.flush();
  clearTransferFiles();
}
onSessionEnd(clearAllTransfers);

/**
 * After a file was shown, shared or printed. The iOS share sheet and print
 * dialog answer once closed; Quick Look and every Android handoff answer
 * while the file may still be read.
 */
function afterUse(transfer: Transfer, shown: "preview" | "share" | "print" | null): void {
  if (shown === null || (Platform.OS === "ios" && shown !== "preview")) fileCleanup.now(transfer);
  else fileCleanup.later(transfer);
}

function dropExpiredTransfers(): void {
  for (const transfer of transfers.removeExpired()) deleteTransferFile(transfer);
}

async function share(params: NativeRequestParams<"share">): Promise<RequestOutcome> {
  const text = params.text ?? "";
  // iOS shares `url` as a link (with a preview); Android only reads `message`.
  const content =
    Platform.OS === "ios"
      ? params.url
        ? { url: params.url, message: params.text }
        : { message: text }
      : { message: [params.text, params.url].filter(Boolean).join("\n"), title: params.title };
  const result = await Share.share(content, {
    subject: params.title,
    dialogTitle: params.title,
  });
  return done({ shared: result.action === Share.sharedAction });
}

async function openBrowser(params: NativeRequestParams<"browser.open">): Promise<RequestOutcome> {
  const host = parseUrl(params.url)?.hostname ?? "";
  if (PURCHASE_HOSTS.has(host))
    return failed("not_allowed", "Purchases are not available in the app");
  if (params.presentation === "system") {
    await Linking.openURL(params.url);
  } else {
    await openInAppBrowser(params.url);
  }
  return done({ opened: true });
}

async function authSession(
  params: NativeRequestParams<"browser.authSession">,
  context: RequestContext,
): Promise<RequestOutcome> {
  const parsed = parseUrl(params.url);
  if (!parsed || (parsed.origin !== BACKEND_ORIGIN && !AUTH_SESSION_HOSTS.has(parsed.hostname))) {
    return failed("not_allowed", "This site cannot start a browser session");
  }
  const result = await WebBrowser.openAuthSessionAsync(params.url, LOUEZ_NATIVE_RETURN_URL_PREFIX);
  if (result.type !== "success") {
    return done({ type: result.type === "cancel" ? "cancel" : "dismiss", returnPath: null });
  }
  const returnPath = readReturnPath(result.url, BACKEND_ORIGIN);
  if (returnPath) context.openPage(returnPath);
  return done({ type: "success", returnPath });
}

function startTransfer(
  params: NativeRequestParams<"file.chunk.start">,
  context: RequestContext,
): RequestOutcome {
  dropExpiredTransfers();
  const started = transfers.start(context.owner, params, {
    afterTouch: context.touches.recent(),
  });
  if (!started.ok) return failed(started.code, started.message);
  try {
    createTransferFile(started.transfer);
  } catch {
    transfers.remove(started.transfer.id);
    return failed("failed", "Could not create the file");
  }
  return done({ transferId: started.transfer.id });
}

async function appendChunk(
  params: NativeRequestParams<"file.chunk.append">,
  context: RequestContext,
): Promise<RequestOutcome> {
  const taken = transfers.takeChunk(context.owner, params);
  if (!taken.ok) return failed(taken.code, taken.message);
  try {
    await appendToTransferFile(taken.transfer, taken.bytes);
  } catch {
    transfers.remove(taken.transfer.id);
    deleteTransferFile(taken.transfer);
    return failed("failed", "Could not write the file");
  }
  const transfer = transfers.written(taken.transfer.id, taken.bytes.byteLength);
  return transfer
    ? done({ receivedBytes: transfer.receivedBytes })
    : failed("failed", "The transfer was dropped");
}

function abortTransfer(
  params: NativeRequestParams<"file.chunk.abort">,
  context: RequestContext,
): RequestOutcome {
  const transfer = transfers.get(context.owner, params.transferId);
  if (transfer) {
    transfers.remove(transfer.id);
    deleteTransferFile(transfer);
  }
  return done(null);
}

async function openFile(
  params: NativeRequestParams<"file.open">,
  context: RequestContext,
): Promise<RequestOutcome> {
  const consumed = transfers.consume(context.owner, params.transferId);
  if (!consumed.ok) return failed(consumed.code, consumed.message);
  const { transfer } = consumed;
  // A tap opened this one: the viewer of an earlier file was closed.
  fileCleanup.flush();
  let shown: "preview" | "share" | null = null;
  try {
    if (params.mode === "preview") shown = await previewTransferFile(transfer);
    else if (await shareTransferFile(transfer)) shown = "share";
  } finally {
    afterUse(transfer, shown);
  }
  return shown ? done({ opened: true }) : failed("unsupported", "No app can open this file");
}

async function print(
  params: NativeRequestParams<"print">,
  context: RequestContext,
): Promise<RequestOutcome> {
  if ("transferId" in params) {
    const complete = transfers.complete(context.owner, params.transferId);
    if (!complete.ok) return failed(complete.code, complete.message);
    if (complete.transfer.mimeType !== "application/pdf") {
      return failed("invalid_params", "Only a PDF can be printed");
    }
    const { transfer } = complete;
    transfers.remove(transfer.id);
    fileCleanup.flush();
    let printed = false;
    try {
      await printTransferFile(transfer);
      printed = true;
    } finally {
      afterUse(transfer, printed ? "print" : null);
    }
  } else {
    const rendered = await printHtml(sanitizePrintHtml(params.html, BACKEND_ORIGIN));
    if (rendered) renderedCleanup.later(rendered);
  }
  return done({ printed: true });
}

async function run(request: BridgeRequest, context: RequestContext): Promise<RequestOutcome> {
  switch (request.type) {
    case "haptics":
      playHaptic(request.params.style);
      return done(null);
    case "share":
      return share(request.params);
    case "browser.open":
      return openBrowser(request.params);
    case "browser.authSession":
      return authSession(request.params, context);
    case "push.getStatus":
      return done(await getPushStatus());
    case "push.requestPermission":
      return done(await requestPushPermission());
    case "app.openSettings":
      await Linking.openSettings();
      return done({ opened: true });
    case "file.chunk.start":
      return startTransfer(request.params, context);
    case "file.chunk.append":
      return appendChunk(request.params, context);
    case "file.chunk.abort":
      return abortTransfer(request.params, context);
    case "file.open":
      return openFile(request.params, context);
    case "print":
      return print(request.params, context);
  }
}

/** The transfer a request shows, if any. */
function fileFlowOf(request: BridgeRequest, context: RequestContext): FileFlow | null {
  const id =
    request.type === "file.open"
      ? request.params.transferId
      : request.type === "print" && "transferId" in request.params
        ? request.params.transferId
        : null;
  return id ? transfers.get(context.owner, id) : null;
}

export async function handleRequest(
  request: BridgeRequest,
  context: RequestContext,
): Promise<RequestOutcome> {
  const allowed = touchAllows(request.type, context.touches, {
    now: Date.now(),
    assisted: screenReaderOn,
    file: fileFlowOf(request, context),
  });
  if (!allowed) return failed("not_allowed", `${request.type} needs a touch on the page`);
  if (request.type === "haptics" && !limits.haptic()) {
    return failed("not_allowed", "Too many haptics");
  }
  const release = MODAL_REQUESTS.has(request.type) ? limits.openModal() : null;
  if (MODAL_REQUESTS.has(request.type) && !release) {
    return failed("not_allowed", "Something is already open over the app");
  }
  try {
    return await run(request, context);
  } catch (error) {
    return failed("failed", error instanceof Error ? error.message.slice(0, 200) : "Failed");
  } finally {
    release?.();
  }
}
