import { createCropper } from "@zriz/core";
import type { CropValue } from "@zriz/core";
import { attachImage, exportCrop, loadImage } from "@zriz/core/dom";

export const PRODUCT_IMAGE_ASPECT_RATIO = 4 / 3;
/** Deepest zoom: a frame a fifth of the largest 4:3 one, the former 20 % floor. */
export const PRODUCT_IMAGE_MAX_ZOOM = 5;
const CROP_EXPORT_QUALITY = 0.92;

type CropExportType = "image/jpeg" | "image/png" | "image/webp";

const CROP_SUPPORTED_MIME_TYPES = new Set<string>(["image/jpeg", "image/png", "image/webp"]);

export function isCropSupportedMime(mimeType: string): boolean {
  return CROP_SUPPORTED_MIME_TYPES.has(mimeType.toLowerCase());
}

function toCropExportType(mimeType: string): CropExportType {
  const normalized = mimeType.toLowerCase();
  return isCropSupportedMime(normalized) ? (normalized as CropExportType) : "image/jpeg";
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => {
      resolve(reader.result as string);
    };

    reader.onerror = () => {
      reject(new Error("Failed to read file"));
    };

    reader.readAsDataURL(file);
  });
}

export function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => {
      resolve(reader.result as string);
    };

    reader.onerror = () => {
      reject(new Error("Failed to read blob"));
    };

    reader.readAsDataURL(blob);
  });
}

/**
 * Decodes a data URL in place: fetch(dataUrl) is blocked by connect-src in
 * production and can be intercepted by third-party network instrumentation.
 * The cropper gets this Blob rather than the URL for the same reason.
 */
export function dataUrlToBlob(dataUrl: string): Blob {
  const [header = "", payload = ""] = dataUrl.split(",");
  const mimeType = header.match(/^data:([^;,]+)/)?.[1] || "image/jpeg";

  let bytes: Uint8Array<ArrayBuffer>;
  if (header.includes(";base64")) {
    const binary = atob(payload);
    bytes = new Uint8Array(new ArrayBuffer(binary.length));
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
  } else {
    const encoded = new TextEncoder().encode(decodeURIComponent(payload));
    bytes = new Uint8Array(new ArrayBuffer(encoded.length));
    bytes.set(encoded);
  }

  return new Blob([bytes], { type: mimeType });
}

/**
 * Cuts a queued photo to its crop, at the crop's full source resolution, in
 * the photo's own format. The queue uploads once every photo is decided, after
 * the editor of the earlier ones has unmounted, so the crop is replayed on a
 * headless cropper from its saved value. `null` is a crop nobody touched: the
 * largest centred 4:3 frame, where the editor opens.
 */
export async function exportProductImageCrop({
  source,
  crop,
  mimeType,
}: {
  source: Blob;
  crop: CropValue | null;
  mimeType: string;
}): Promise<Blob> {
  const cropper = createCropper({
    maxZoom: PRODUCT_IMAGE_MAX_ZOOM,
    ...(crop ? { value: crop } : { defaultValue: { aspect: PRODUCT_IMAGE_ASPECT_RATIO } }),
  });

  try {
    attachImage(cropper, await loadImage(source));
    const { blob } = await exportCrop(cropper, {
      type: toCropExportType(mimeType),
      quality: CROP_EXPORT_QUALITY,
    });
    return blob;
  } finally {
    attachImage(cropper, null);
    cropper.destroy();
  }
}
