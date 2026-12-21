/**
 * Bookkeeping of the files a page hands over in pieces (`file.chunk.*`):
 * who started each transfer, which piece comes next, how much arrived, and
 * when an unfinished one is dropped. Pure (no Expo import) so it runs under
 * `node --test`; files.ts writes the bytes.
 */
import {
  decodeBase64,
  decodedBase64Length,
  matchesFileSignature,
  normalizeMimeType,
  safeFilename,
} from "./file-helpers";
import { LOUEZ_NATIVE_FILE_CHUNK_BYTES, type NativeErrorCode } from "./protocol";

export interface Transfer {
  /** 32 lower-case hex characters, chosen by the app. */
  id: string;
  /** The WebView that started it: only that one may add to it or open it. */
  owner: string;
  filename: string;
  mimeType: string;
  totalBytes: number;
  receivedBytes: number;
  nextIndex: number;
  /** A piece is being written: the next one waits for it. */
  writing: boolean;
  touchedAt: number;
  startedAt: number;
  /** Started right after a real touch on its WebView (request-gate.ts). */
  afterTouch: boolean;
}

export interface TransferFailure {
  ok: false;
  code: NativeErrorCode;
  message: string;
}

const fail = (code: NativeErrorCode, message: string): TransferFailure => ({
  ok: false,
  code,
  message,
});

export interface TransferBookOptions {
  /** 32 hex characters, random. */
  createId: () => string;
  now?: () => number;
  /** Unfinished or unopened transfers older than this are dropped. */
  ttlMs?: number;
  maxConcurrent?: number;
}

export class TransferBook {
  private readonly transfers = new Map<string, Transfer>();
  private readonly createId: () => string;
  private readonly now: () => number;
  private readonly ttlMs: number;
  private readonly maxConcurrent: number;

  constructor(options: TransferBookOptions) {
    this.createId = options.createId;
    this.now = options.now ?? Date.now;
    this.ttlMs = options.ttlMs ?? 5 * 60_000;
    this.maxConcurrent = options.maxConcurrent ?? 4;
  }

  start(
    owner: string,
    params: { filename: string; mimeType: string; totalBytes: number },
    options: { afterTouch?: boolean } = {},
  ): { ok: true; transfer: Transfer } | TransferFailure {
    if (this.transfers.size >= this.maxConcurrent) {
      return fail("failed", "Too many files at once");
    }
    const id = this.createId();
    if (!/^[a-f0-9]{32}$/.test(id) || this.transfers.has(id)) {
      return fail("failed", "No transfer id");
    }
    const mimeType = normalizeMimeType(params.mimeType);
    const transfer: Transfer = {
      id,
      owner,
      filename: safeFilename(params.filename, mimeType),
      mimeType,
      totalBytes: params.totalBytes,
      receivedBytes: 0,
      nextIndex: 0,
      writing: false,
      touchedAt: this.now(),
      startedAt: this.now(),
      afterTouch: options.afterTouch === true,
    };
    this.transfers.set(id, transfer);
    return { ok: true, transfer };
  }

  /**
   * Checks the next piece and decodes it. On success the transfer waits for
   * `written` (or `remove` when writing failed) before taking another piece.
   */
  takeChunk(
    owner: string,
    params: { transferId: string; index: number; data: string },
  ): { ok: true; transfer: Transfer; bytes: Uint8Array } | TransferFailure {
    const transfer = this.owned(owner, params.transferId);
    if (!transfer) return fail("invalid_params", "Unknown transfer");
    if (transfer.writing)
      return fail("invalid_params", "The previous piece is still being written");
    if (params.index !== transfer.nextIndex)
      return fail("invalid_params", "Pieces must come in order");
    const length = decodedBase64Length(params.data);
    if (length <= 0 || length > LOUEZ_NATIVE_FILE_CHUNK_BYTES) {
      return fail("invalid_params", "Bad piece size");
    }
    if (transfer.receivedBytes + length > transfer.totalBytes) {
      return fail("too_large", "More bytes than announced");
    }
    let bytes: Uint8Array;
    try {
      bytes = decodeBase64(params.data);
    } catch {
      return fail("invalid_params", "Bad base64");
    }
    if (transfer.nextIndex === 0 && !matchesFileSignature(bytes, transfer.mimeType)) {
      return fail("invalid_params", "The content does not match its type");
    }
    transfer.writing = true;
    transfer.touchedAt = this.now();
    return { ok: true, transfer, bytes };
  }

  /** The piece taken last is on disk. */
  written(id: string, byteLength: number): Transfer | null {
    const transfer = this.transfers.get(id);
    if (!transfer) return null;
    transfer.writing = false;
    transfer.receivedBytes += byteLength;
    transfer.nextIndex += 1;
    transfer.touchedAt = this.now();
    return transfer;
  }

  /** A transfer of `owner` that received every announced byte. */
  complete(owner: string, id: string): { ok: true; transfer: Transfer } | TransferFailure {
    const transfer = this.owned(owner, id);
    if (!transfer) return fail("invalid_params", "Unknown transfer");
    if (transfer.writing || transfer.receivedBytes !== transfer.totalBytes) {
      return fail("invalid_params", "The file is not complete");
    }
    transfer.touchedAt = this.now();
    return { ok: true, transfer };
  }

  /**
   * Takes a complete transfer of `owner` out of the book: its slot is free at
   * once, and the caller owns its file (shown, printed, then deleted).
   */
  consume(owner: string, id: string): { ok: true; transfer: Transfer } | TransferFailure {
    const complete = this.complete(owner, id);
    if (complete.ok) this.transfers.delete(id);
    return complete;
  }

  get(owner: string, id: string): Transfer | null {
    return this.owned(owner, id);
  }

  remove(id: string): Transfer | null {
    const transfer = this.transfers.get(id) ?? null;
    this.transfers.delete(id);
    return transfer;
  }

  /** Drops every transfer of a WebView (it was unmounted or loaded another document). */
  removeOwner(owner: string): Transfer[] {
    return this.removeWhere((transfer) => transfer.owner === owner);
  }

  /** Drops every transfer (the session ended). */
  removeAll(): Transfer[] {
    return this.removeWhere(() => true);
  }

  /** Drops transfers left untouched for longer than the time limit. */
  removeExpired(): Transfer[] {
    const limit = this.now() - this.ttlMs;
    return this.removeWhere((transfer) => !transfer.writing && transfer.touchedAt < limit);
  }

  private owned(owner: string, id: string): Transfer | null {
    const transfer = this.transfers.get(id);
    return transfer && transfer.owner === owner ? transfer : null;
  }

  private removeWhere(test: (transfer: Transfer) => boolean): Transfer[] {
    const removed: Transfer[] = [];
    for (const transfer of this.transfers.values()) {
      if (test(transfer)) removed.push(transfer);
    }
    for (const transfer of removed) this.transfers.delete(transfer.id);
    return removed;
  }
}
