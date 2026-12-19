import { NativeBridgeError, nativeRequest } from "@/lib/native/bridge";
import {
  LOUEZ_NATIVE_FILE_CHUNK_BYTES,
  LOUEZ_NATIVE_MAX_FILE_BYTES,
  type NativeFileMode,
} from "@/lib/native/protocol";

/**
 * Hands a file to the app through `file.chunk.*` (protocol.ts): the bytes go
 * in base64 pieces of at most LOUEZ_NATIVE_FILE_CHUNK_BYTES, then the app
 * shows its preview or share sheet. Used by lib/native/capabilities.ts.
 */

const BASE64_SLICE = 0x8000;

/** Base64 of raw bytes, in slices so `String.fromCharCode` never overflows the stack. */
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += BASE64_SLICE) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + BASE64_SLICE));
  }
  return btoa(binary);
}

/** The pieces' boundaries, in order from 0. */
export function chunkRanges(
  totalBytes: number,
  chunkBytes: number = LOUEZ_NATIVE_FILE_CHUNK_BYTES,
): Array<{ index: number; start: number; end: number }> {
  const ranges: Array<{ index: number; start: number; end: number }> = [];
  for (let start = 0, index = 0; start < totalBytes; start += chunkBytes, index += 1) {
    ranges.push({ index, start, end: Math.min(start + chunkBytes, totalBytes) });
  }
  return ranges;
}

/** A file's media type without parameters, `application/octet-stream` when unknown. */
export function normalizeMimeType(mimeType: string | null | undefined): string {
  const base = mimeType?.split(";")[0]?.trim().toLowerCase();
  return base || "application/octet-stream";
}

/** Sends `blob` to the app and returns the transfer's id, ready for `file.open` or `print`. */
export async function transferFileToApp(blob: Blob, filename: string): Promise<string> {
  if (blob.size === 0) throw new NativeBridgeError("invalid_params", "Empty file");
  if (blob.size > LOUEZ_NATIVE_MAX_FILE_BYTES) {
    throw new NativeBridgeError("too_large", "File over the app's limit");
  }
  const { transferId } = await nativeRequest("file.chunk.start", {
    filename,
    mimeType: normalizeMimeType(blob.type),
    totalBytes: blob.size,
  });
  try {
    for (const { index, start, end } of chunkRanges(blob.size)) {
      const bytes = new Uint8Array(await blob.slice(start, end).arrayBuffer());
      const { receivedBytes } = await nativeRequest("file.chunk.append", {
        transferId,
        index,
        data: bytesToBase64(bytes),
      });
      // The app counts every byte it wrote: a piece lost or written twice ends the transfer.
      if (receivedBytes !== end) {
        throw new NativeBridgeError("failed", `The app holds ${receivedBytes} of ${end} bytes`);
      }
    }
  } catch (error) {
    await nativeRequest("file.chunk.abort", { transferId }).catch(() => null);
    throw error;
  }
  return transferId;
}

/**
 * Sends `blob` to the app and opens it there: the preview (PDF, image) or the
 * share sheet. Throws when the app could not show it.
 */
export async function openFileInApp(
  blob: Blob,
  filename: string,
  mode: NativeFileMode,
): Promise<void> {
  const transferId = await transferFileToApp(blob, filename);
  const { opened } = await nativeRequest("file.open", { transferId, mode });
  if (!opened) throw new NativeBridgeError("failed", "The app could not open the file");
}
