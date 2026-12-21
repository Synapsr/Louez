/**
 * Files a page hands over (`file.*`): written piece by piece to the app's
 * cache, shown in the system preview or the share sheet, printed, then
 * deleted. Each transfer has its own folder, so its file keeps the name the
 * page gave it (the share sheet shows it).
 */
import { Directory, File, FileMode, Paths } from "expo-file-system";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";

import { PREVIEW_MIME_TYPES, utiForMimeType } from "./file-helpers";
import type { Transfer } from "./transfers";

const ROOT = "louez-files";

const root = () => new Directory(Paths.cache, ROOT);
/** Pages Android rendered to print. Transfer folders are hex ids: no clash. */
const printedFolder = () => new Directory(Paths.cache, ROOT, "printed");
const folderOf = (transfer: Transfer) => new Directory(Paths.cache, ROOT, transfer.id);
export const fileOf = (transfer: Transfer) => new File(folderOf(transfer), transfer.filename);

/** An empty file for a new transfer. */
export function createTransferFile(transfer: Transfer): void {
  const folder = folderOf(transfer);
  if (!folder.exists) folder.create({ intermediates: true, idempotent: true });
  fileOf(transfer).create({ overwrite: true });
}

/** Adds the next piece at the end of the file. */
export async function appendToTransferFile(transfer: Transfer, bytes: Uint8Array): Promise<void> {
  const handle = fileOf(transfer).open(FileMode.Append);
  try {
    await handle.writeBytes(bytes);
  } finally {
    handle.close();
  }
}

export function deleteTransferFile(transfer: Transfer): void {
  try {
    const folder = folderOf(transfer);
    if (folder.exists) folder.delete();
  } catch {
    // Already gone, or the cache was cleared: nothing to do.
  }
}

/**
 * Removes every file left by an earlier run (the app was killed mid-transfer
 * or while Android printed a page).
 */
export function clearTransferFiles(): void {
  try {
    const folder = root();
    if (folder.exists) folder.delete();
  } catch {
    // The cache is the system's to clear anyway.
  }
}

/** The share sheet with the file. True when it was shown. */
export async function shareTransferFile(transfer: Transfer): Promise<boolean> {
  if (!(await Sharing.isAvailableAsync())) return false;
  await Sharing.shareAsync(fileOf(transfer).uri, {
    mimeType: transfer.mimeType,
    UTI: utiForMimeType(transfer.mimeType),
    dialogTitle: transfer.filename,
  });
  return true;
}

/**
 * The system preview (Quick Look on iOS, the PDF or image viewer on Android)
 * for PDFs and images, else the share sheet. Says which one showed, or null.
 */
export async function previewTransferFile(transfer: Transfer): Promise<"preview" | "share" | null> {
  const file = fileOf(transfer);
  if (PREVIEW_MIME_TYPES.has(transfer.mimeType)) {
    const options = { mimeType: transfer.mimeType };
    if (await file.canPreview(options).catch(() => false)) {
      await file.preview({ ...options, title: transfer.filename });
      return "preview";
    }
  }
  return (await shareTransferFile(transfer)) ? "share" : null;
}

/** Prints a PDF transfer. */
export async function printTransferFile(transfer: Transfer): Promise<void> {
  await Print.printAsync({ uri: fileOf(transfer).uri });
}

/**
 * Prints an HTML document. iOS prints it directly; Android renders it to a
 * PDF first (its print service handles a file more reliably), then prints
 * that. Android answers once its dialog shows, and its print service reads
 * the PDF afterwards: the PDF's address is returned for the caller to
 * delete later (null on iOS). The PDF is moved into the app's own folder,
 * so a run that dies before deleting it leaves it for the next start to
 * clear (clearTransferFiles).
 */
export async function printHtml(html: string): Promise<string | null> {
  if (Platform.OS === "ios") {
    await Print.printAsync({ html });
    return null;
  }
  const uri = intoPrintedFolder((await Print.printToFileAsync({ html })).uri);
  try {
    await Print.printAsync({ uri });
  } catch (error) {
    deleteRenderedFile(uri);
    throw error;
  }
  return uri;
}

/**
 * Moves a rendered PDF out of expo-print's cache folder. If that fails, it
 * prints from where it is: still deleted after printing, only a killed run
 * would leave it.
 */
function intoPrintedFolder(uri: string): string {
  try {
    const folder = printedFolder();
    if (!folder.exists) folder.create({ intermediates: true, idempotent: true });
    const file = new File(uri);
    file.moveSync(folder);
    return file.uri;
  } catch {
    return uri;
  }
}

/** Deletes a PDF that printHtml rendered. */
export function deleteRenderedFile(uri: string): void {
  try {
    new File(uri).delete();
  } catch {
    // A leftover in the cache.
  }
}
