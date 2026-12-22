import sharp from "sharp";

/**
 * Removes what a photo says about where, when and with what it was taken
 * (EXIF with its GPS position, XMP, IPTC, comments) before Louez stores it.
 * Stored images are public: a product photo taken at home must not publish
 * the address.
 *
 * The pixels are kept as they are: metadata blocks are cut out of the file,
 * nothing is decoded or encoded again. One exception: a photo whose EXIF
 * orientation turns it (most phone photos held upright) is drawn upright
 * with sharp, then encoded again in its own format at high quality (PNG and
 * lossless WebP stay lossless), since without the orientation it would show
 * sideways. Animated images are never encoded again.
 *
 * Kept: the colour profile (ICC), the JFIF and Adobe blocks a JPEG decoder
 * needs, PNG colour and density chunks, a GIF's loop setting. Dropped as
 * well: whatever follows the end of the image, such as the extra pictures a
 * phone appends to a JPEG (Multi-Picture Format), which carry their own EXIF.
 *
 * Bytes that are neither JPEG, PNG, WebP nor GIF are returned as they are:
 * what accepts an upload refuses them already. Bytes that claim one of those
 * formats but cannot be read throw `UnreadableImageError`.
 */
export async function stripImageMetadata(bytes: Uint8Array): Promise<Uint8Array> {
  const format = formatOf(bytes);
  if (!format) return bytes;
  const stripped = STRIPPERS[format](bytes);
  if (stripped.exif && !stripped.animated) {
    try {
      const { orientation } = await sharp(bytes).metadata();
      if (orientation !== undefined && orientation > 1) {
        return await drawUpright(bytes, format, stripped.lossless);
      }
    } catch (error) {
      // sharp cannot decode what the blocks around the pixels promised.
      throw new UnreadableImageError(
        format,
        error instanceof Error ? error.message : "undecodable",
      );
    }
  }
  return stripped.removed ? stripped.bytes : bytes;
}

export class UnreadableImageError extends Error {
  constructor(format: ImageFormat, reason: string) {
    super(`Unreadable ${format} image: ${reason}`);
    this.name = "UnreadableImageError";
  }
}

type ImageFormat = "jpeg" | "png" | "webp" | "gif";

interface Stripped {
  bytes: Uint8Array;
  /** Whether anything was cut out. */
  removed: boolean;
  /** Whether an EXIF block was among them: only it holds the orientation. */
  exif: boolean;
  animated: boolean;
  /** A lossless WebP: encoded again losslessly if it must be. */
  lossless: boolean;
}

const ascii = (bytes: Uint8Array, start: number, length: number) =>
  String.fromCharCode(...bytes.subarray(start, start + length));

const formatOf = (bytes: Uint8Array): ImageFormat | null => {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpeg";
  if (ascii(bytes, 0, 8) === "\x89PNG\r\n\x1a\n") return "png";
  if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP") return "webp";
  if (ascii(bytes, 0, 6) === "GIF87a" || ascii(bytes, 0, 6) === "GIF89a") return "gif";
  return null;
};

/** Joins the kept ranges of `bytes`, `[start, end)` each. */
const join = (bytes: Uint8Array, ranges: readonly (readonly [number, number])[]) => {
  const size = ranges.reduce((total, [start, end]) => total + end - start, 0);
  const out = new Uint8Array(size);
  let offset = 0;
  for (const [start, end] of ranges) {
    out.set(bytes.subarray(start, end), offset);
    offset += end - start;
  }
  return out;
};

// --- JPEG ------------------------------------------------------------------

const SOS = 0xda;
const EOI = 0xd9;
const APP0 = 0xe0;
const APP1 = 0xe1;
const APP2 = 0xe2;
const APP14 = 0xee;
const APP15 = 0xef;
const COM = 0xfe;

/** A marker with no length after it: TEM and the restart markers. */
const isStandalone = (marker: number) => marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7);

/**
 * A JPEG without its EXIF and XMP (APP1), IPTC (APP13), comments, the other
 * application blocks cameras and editors add, and what follows its end.
 * Kept: JFIF (APP0), the ICC profile (APP2 `ICC_PROFILE`), Adobe (APP14),
 * and the tables and scans, byte for byte.
 */
function stripJpeg(bytes: Uint8Array): Stripped {
  const fail = (reason: string) => new UnreadableImageError("jpeg", reason);
  const kept: [number, number][] = [[0, 2]];
  let removed = false;
  let exif = false;
  let position = 2;

  while (position < bytes.length) {
    if (bytes[position] !== 0xff) throw fail(`no marker at byte ${position}`);
    // Any number of 0xFF may pad a marker.
    while (bytes[position] === 0xff) position++;
    if (position >= bytes.length) break;
    const marker = bytes[position++];
    const start = position - 2;

    if (marker === EOI) {
      kept.push([start, position]);
      // Anything after the end, a phone's appended pictures included, goes.
      if (position < bytes.length) removed = true;
      return { bytes: join(bytes, kept), removed, exif, animated: false, lossless: false };
    }
    if (isStandalone(marker)) {
      kept.push([start, position]);
      continue;
    }

    if (position + 2 > bytes.length) throw fail("truncated segment");
    const length = (bytes[position] << 8) | bytes[position + 1];
    if (length < 2) throw fail(`segment length ${length}`);
    const end = position + length;
    if (end > bytes.length) throw fail("truncated segment");

    const isApplication = marker >= APP0 && marker <= APP15;
    const keep = isApplication
      ? marker === APP0 ||
        marker === APP14 ||
        (marker === APP2 && ascii(bytes, position + 2, 12) === "ICC_PROFILE\0")
      : marker !== COM;
    if (keep) {
      kept.push([start, end]);
    } else {
      removed = true;
      if (marker === APP1 && ascii(bytes, position + 2, 6) === "Exif\0\0") exif = true;
    }
    position = end;

    if (marker === SOS) {
      // The scan's data runs to the next marker: 0xFF followed by neither
      // 0x00 (an escaped 0xFF) nor a restart marker.
      const scanStart = position;
      while (position < bytes.length) {
        const next = bytes[position + 1];
        if (bytes[position] === 0xff && next !== 0x00 && !(next >= 0xd0 && next <= 0xd7)) break;
        position++;
      }
      kept.push([scanStart, position]);
    }
  }
  // A file cut short of its end: decoders show what is there, so it is kept.
  return { bytes: join(bytes, kept), removed, exif, animated: false, lossless: false };
}

// --- PNG -------------------------------------------------------------------

/** Chunks that describe the photo rather than draw it. */
const PNG_METADATA = new Set(["eXIf", "tEXt", "zTXt", "iTXt", "tIME"]);

function stripPng(bytes: Uint8Array): Stripped {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const kept: [number, number][] = [[0, 8]];
  let removed = false;
  let exif = false;
  let animated = false;
  let position = 8;
  while (position + 12 <= bytes.length) {
    const end = position + 12 + view.getUint32(position);
    if (end > bytes.length) throw new UnreadableImageError("png", "truncated chunk");
    const type = ascii(bytes, position + 4, 4);
    if (PNG_METADATA.has(type)) {
      removed = true;
      if (type === "eXIf") exif = true;
    } else {
      kept.push([position, end]);
    }
    if (type === "acTL") animated = true;
    position = end;
    if (type === "IEND") break;
  }
  if (position < bytes.length) removed = true;
  return { bytes: join(bytes, kept), removed, exif, animated, lossless: true };
}

// --- WebP ------------------------------------------------------------------

/** The VP8X flags that announce EXIF and XMP chunks. */
const VP8X_EXIF = 0x08;
const VP8X_XMP = 0x04;
const VP8X_ANIMATION = 0x02;

function stripWebp(bytes: Uint8Array): Stripped {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const riffEnd = Math.min(8 + view.getUint32(4, true), bytes.length);
  const kept: [number, number][] = [];
  let removed = riffEnd < bytes.length;
  let exif = false;
  let animated = false;
  let lossless = false;
  let vp8x: number | null = null;
  let position = 12;
  while (position + 8 <= riffEnd) {
    const type = ascii(bytes, position, 4);
    const size = view.getUint32(position + 4, true);
    const end = position + 8 + size + (size & 1);
    if (position + 8 + size > riffEnd) throw new UnreadableImageError("webp", "truncated chunk");
    if (type === "EXIF" || type === "XMP ") {
      removed = true;
      if (type === "EXIF") exif = true;
    } else {
      kept.push([position, Math.min(end, riffEnd)]);
    }
    if (type === "VP8X") vp8x = position + 8;
    if (type === "ANIM") animated = true;
    if (type === "VP8L") lossless = true;
    position = end;
  }
  if (vp8x !== null && (bytes[vp8x] & VP8X_ANIMATION) !== 0) animated = true;
  if (!removed) return { bytes, removed, exif, animated, lossless };

  const body = join(bytes, kept);
  const out = new Uint8Array(12 + body.length);
  out.set(bytes.subarray(0, 12));
  out.set(body, 12);
  new DataView(out.buffer).setUint32(4, out.length - 8, true);
  if (vp8x !== null) {
    // The VP8X chunk sits at the same place: it is always the first.
    const flags = 12 + 8;
    if (ascii(out, 12, 4) === "VP8X") out[flags] &= ~(VP8X_EXIF | VP8X_XMP);
  }
  return { bytes: out, removed, exif, animated, lossless };
}

// --- GIF -------------------------------------------------------------------

function stripGif(bytes: Uint8Array): Stripped {
  const fail = (reason: string) => new UnreadableImageError("gif", reason);
  const colorTable = (packed: number) =>
    (packed & 0x80) !== 0 ? 3 * 2 ** ((packed & 0x07) + 1) : 0;
  /** The position after the sub-blocks starting at `position`. */
  const skipSubBlocks = (from: number) => {
    let position = from;
    while (position < bytes.length) {
      const length = bytes[position++];
      if (length === 0) return position;
      position += length;
    }
    throw fail("truncated data");
  };

  let position = 13 + colorTable(bytes[10]);
  const kept: [number, number][] = [[0, position]];
  let removed = false;
  let images = 0;
  while (position < bytes.length) {
    const start = position;
    const introducer = bytes[position];
    if (introducer === 0x3b) {
      kept.push([start, position + 1]);
      position++;
      break;
    }
    if (introducer === 0x2c) {
      images++;
      position += 10 + colorTable(bytes[position + 9]) + 1;
      position = skipSubBlocks(position);
      kept.push([start, position]);
      continue;
    }
    if (introducer !== 0x21) throw fail(`unknown block at byte ${position}`);
    const label = bytes[position + 1];
    position = skipSubBlocks(position + 2);
    const isXmp = label === 0xff && ascii(bytes, start + 3, 11) === "XMP DataXMP";
    if (label === 0xfe || isXmp) removed = true;
    else kept.push([start, position]);
  }
  if (position < bytes.length) removed = true;
  return { bytes: join(bytes, kept), removed, exif: false, animated: images > 1, lossless: true };
}

const STRIPPERS: Record<ImageFormat, (bytes: Uint8Array) => Stripped> = {
  jpeg: stripJpeg,
  png: stripPng,
  webp: stripWebp,
  gif: stripGif,
};

// --- Turning a photo upright -------------------------------------------------

/**
 * The photo drawn the way its EXIF orientation shows it, in its own format,
 * with its colour profile and no other metadata (sharp writes none unless
 * told to).
 */
async function drawUpright(
  bytes: Uint8Array,
  format: ImageFormat,
  lossless: boolean,
): Promise<Uint8Array> {
  const image = sharp(bytes).rotate().keepIccProfile();
  const { chromaSubsampling, isProgressive } = await sharp(bytes).metadata();
  switch (format) {
    case "jpeg":
      image.jpeg({
        quality: 92,
        progressive: isProgressive === true,
        chromaSubsampling: chromaSubsampling === "4:4:4" ? "4:4:4" : "4:2:0",
      });
      break;
    case "png":
      image.png();
      break;
    case "webp":
      image.webp(lossless ? { lossless: true } : { quality: 92, alphaQuality: 100 });
      break;
    case "gif":
      image.gif();
      break;
  }
  return new Uint8Array(await image.toBuffer());
}
