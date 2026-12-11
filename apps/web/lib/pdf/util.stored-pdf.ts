/** The bytes of a stored document's PDF, as they were stored; null when it holds none. */
export function storedPdfBuffer(document: { fileUrl: string | null }): Buffer | null {
  if (!document.fileUrl) {
    return null;
  }

  // If it's a base64 data URL
  if (document.fileUrl.startsWith("data:application/pdf;base64,")) {
    const base64 = document.fileUrl.replace("data:application/pdf;base64,", "");
    return Buffer.from(base64, "base64");
  }

  // In production, fetch from R2/S3
  // For now, return null for URLs
  return null;
}
