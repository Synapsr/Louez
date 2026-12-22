import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { crc32 } from "node:zlib";
import { test } from "node:test";

import sharp, { type Sharp } from "sharp";

import { stripImageMetadata, UnreadableImageError } from "./strip-image-metadata";

// A photo's metadata is cut out before it is stored; the pixels stay as they
// are, unless the EXIF orientation turns the photo. sharp is real.

/**
 * A 48×32 phone-like photo: EXIF with a camera (LouezTestCam), a GPS position
 * (48°51′24″N 2°21′09″E) and orientation 6 (shown turned a quarter right),
 * and an ICC colour profile.
 */
const FIXTURE = new Uint8Array(
  readFileSync(new URL("./fixtures/photo-with-gps.jpg", import.meta.url)),
);

const contains = (bytes: Uint8Array, text: string) => Buffer.from(bytes).includes(text);

/** Whether an EXIF block points to a GPS directory (tag 0x8825), in either byte order. */
const hasGps = (exif: Buffer) =>
  exif.includes(Buffer.from([0x88, 0x25])) || exif.includes(Buffer.from([0x25, 0x88]));

const pixels = async (bytes: Uint8Array) => (await sharp(bytes).raw().toBuffer()).toString("hex");

/** A 24×16 gradient, so that a turn shows. */
const gradient = () => {
  const raw = Buffer.alloc(24 * 16 * 3);
  for (let index = 0; index < raw.length; index++) raw[index] = (index * 7) % 256;
  return sharp(raw, { raw: { width: 24, height: 16, channels: 3 } });
};

const GPS_EXIF = {
  IFD0: { Make: "LouezTestCam" },
  IFD3: {
    GPSLatitudeRef: "N",
    GPSLatitude: "48/1 51/1 2400/100",
    GPSLongitudeRef: "E",
    GPSLongitude: "2/1 21/1 900/100",
  },
};
const XMP = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:exif="http://ns.adobe.com/exif/1.0/" exif:GPSLatitude="48,51.4N"/></rdf:RDF></x:xmpmeta>`;

test("the fixture carries a GPS position, a camera and a turning orientation", async () => {
  const metadata = await sharp(FIXTURE).metadata();
  assert.ok(metadata.exif && hasGps(metadata.exif));
  assert.equal(metadata.orientation, 6);
  assert.ok(contains(FIXTURE, "LouezTestCam"));
});

test("a turned phone photo is stored upright, without its EXIF and GPS position", async () => {
  const stripped = await stripImageMetadata(FIXTURE);

  const metadata = await sharp(stripped).metadata();
  assert.equal(metadata.format, "jpeg");
  assert.equal(metadata.exif, undefined);
  assert.equal(metadata.xmp, undefined);
  assert.equal(metadata.orientation, undefined);
  assert.ok(!contains(stripped, "Exif\0\0"));
  assert.ok(!contains(stripped, "LouezTestCam"));
  // Drawn the way it showed: 48×32 turned a quarter is 32×48.
  assert.deepEqual([metadata.width, metadata.height], [32, 48]);
  // As sharp shows the original, auto-turned, within the loss of one encoding.
  const shown = await sharp(FIXTURE).rotate().raw().toBuffer();
  const stored = await sharp(stripped).raw().toBuffer();
  assert.equal(stored.length, shown.length);
  const drift = stored.reduce((total, value, index) => total + Math.abs(value - shown[index]), 0);
  assert.ok(drift / stored.length < 4, `mean drift ${drift / stored.length}`);
  // Its colours keep their profile.
  assert.ok(metadata.icc);
});

test("an upright JPEG loses its metadata without being encoded again", async () => {
  const photo = new Uint8Array(
    await gradient().withExif(GPS_EXIF).withXmp(XMP).jpeg({ quality: 80 }).toBuffer(),
  );
  assert.ok(hasGps((await sharp(photo).metadata()).exif ?? Buffer.alloc(0)));

  const stripped = await stripImageMetadata(photo);

  const metadata = await sharp(stripped).metadata();
  assert.equal(metadata.exif, undefined);
  assert.equal(metadata.xmp, undefined);
  assert.ok(!contains(stripped, "GPSLatitude"));
  assert.ok(stripped.length < photo.length);
  // The very same pixels, and the very same compressed scan: nothing re-encoded.
  assert.equal(await pixels(stripped), await pixels(photo));
  const scan = (bytes: Uint8Array) =>
    Buffer.from(bytes).subarray(Buffer.from(bytes).indexOf("\xff\xda", 0, "latin1"));
  assert.ok(scan(stripped).equals(scan(photo)));
});

test("the pictures a phone appends after a JPEG's end go too", async () => {
  const photo = new Uint8Array(await gradient().jpeg().toBuffer());
  const appended = Buffer.concat([
    photo,
    Buffer.from("\xff\xd8\xff\xe1\x00\x10Exif\0\0GPS-data", "latin1"),
  ]);

  const stripped = await stripImageMetadata(new Uint8Array(appended));

  assert.deepEqual(Buffer.from(stripped), Buffer.from(photo));
});

test("a clean image is stored as it was sent, the same bytes", async () => {
  for (const image of [gradient().jpeg(), gradient().png(), gradient().webp(), gradient().gif()]) {
    const bytes = new Uint8Array(await image.toBuffer());
    assert.equal(await stripImageMetadata(bytes), bytes);
  }
});

/** A PNG chunk: length, type, data and CRC. */
const pngChunk = (type: string, data: string) => {
  const body = Buffer.concat([Buffer.from(type, "latin1"), Buffer.from(data, "latin1")]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(body.length - 4);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
};

test("a PNG loses its EXIF and text chunks, keeping its pixels", async () => {
  const encoded = Buffer.from(await gradient().withExif(GPS_EXIF).png().toBuffer());
  assert.ok(encoded.includes("eXIf"));
  // Text after the header (IHDR: 8 + 25 bytes), as editors write it.
  const photo = new Uint8Array(
    Buffer.concat([
      encoded.subarray(0, 33),
      pngChunk("tEXt", "Comment\0Taken at home"),
      pngChunk("iTXt", `XML:com.adobe.xmp\0\0\0\0\0${XMP}`),
      encoded.subarray(33),
    ]),
  );
  assert.equal(await pixels(photo), await pixels(encoded));

  const stripped = await stripImageMetadata(photo);

  for (const text of ["eXIf", "tEXt", "iTXt", "LouezTestCam", "Taken at home", "GPSLatitude"]) {
    assert.ok(!contains(stripped, text), text);
  }
  assert.equal(await pixels(stripped), await pixels(photo));
});

test("a WebP loses its EXIF and XMP chunks and says so in its header", async () => {
  for (const encode of [
    (image: Sharp) => image.webp({ quality: 80 }),
    (image: Sharp) => image.webp({ lossless: true }),
  ]) {
    const photo = new Uint8Array(
      await encode(gradient().withExif(GPS_EXIF).withXmp(XMP)).toBuffer(),
    );
    assert.ok(contains(photo, "EXIF") && contains(photo, "XMP "));

    const stripped = await stripImageMetadata(photo);

    assert.ok(!contains(stripped, "EXIF") && !contains(stripped, "XMP "));
    assert.ok(!contains(stripped, "LouezTestCam"));
    // The RIFF size is the file's, and the VP8X flags no longer announce them.
    const view = new DataView(stripped.buffer, stripped.byteOffset, stripped.byteLength);
    assert.equal(view.getUint32(4, true), stripped.length - 8);
    assert.equal(stripped[20] & 0x0c, 0);
    const metadata = await sharp(stripped).metadata();
    assert.equal(metadata.exif, undefined);
    assert.equal(await pixels(stripped), await pixels(photo));
  }
});

test("a turned WebP is stored upright", async () => {
  const photo = new Uint8Array(
    await gradient()
      .withExif(GPS_EXIF)
      .withMetadata({ orientation: 6 })
      .webp({ lossless: true })
      .toBuffer(),
  );
  assert.equal((await sharp(photo).metadata()).orientation, 6);

  const stripped = await stripImageMetadata(photo);

  const metadata = await sharp(stripped).metadata();
  assert.equal(metadata.format, "webp");
  assert.equal(metadata.exif, undefined);
  assert.deepEqual([metadata.width, metadata.height], [16, 24]);
  // Lossless stays lossless: exactly what the original shows.
  assert.equal(
    await pixels(stripped),
    (await sharp(photo).rotate().raw().toBuffer()).toString("hex"),
  );
});

test("a GIF loses its comments and XMP, keeping its frames", async () => {
  const frames = Buffer.alloc(24 * 32 * 4, 0xff);
  const plain = new Uint8Array(
    await sharp(frames, { raw: { width: 24, height: 32, channels: 4 } })
      .gif()
      .toBuffer(),
  );
  // A comment extension and an XMP application extension, before the first image.
  const firstImage = Buffer.from(plain).indexOf(0x2c, 13);
  const comment = Buffer.from([0x21, 0xfe, 0x05, ...Buffer.from("home!"), 0x00]);
  const xmp = Buffer.concat([
    Buffer.from([0x21, 0xff, 0x0b]),
    Buffer.from("XMP DataXMP"),
    Buffer.from([0x04, ...Buffer.from("GPS!"), 0x00]),
  ]);
  const photo = new Uint8Array(
    Buffer.concat([
      Buffer.from(plain).subarray(0, firstImage),
      comment,
      xmp,
      Buffer.from(plain).subarray(firstImage),
    ]),
  );
  assert.equal(await pixels(photo), await pixels(plain));

  const stripped = await stripImageMetadata(photo);

  assert.ok(!contains(stripped, "home!") && !contains(stripped, "XMP DataXMP"));
  assert.deepEqual(Buffer.from(stripped), Buffer.from(plain));
});

test("an animated image is never encoded again, whatever its EXIF says", async () => {
  const frame = (background: string) =>
    sharp({ create: { width: 24, height: 16, channels: 4, background } })
      .png()
      .toBuffer();
  const animated = new Uint8Array(
    await sharp([await frame("#f00"), await frame("#00f")], { join: { animated: true } })
      .withExif(GPS_EXIF)
      .withMetadata({ orientation: 6 })
      .webp({ lossless: true })
      .toBuffer(),
  );
  const before = await sharp(animated, { animated: true }).metadata();
  assert.deepEqual([before.pages, before.orientation], [2, 6]);

  const stripped = await stripImageMetadata(animated);

  const metadata = await sharp(stripped, { animated: true }).metadata();
  assert.equal(metadata.pages, 2);
  assert.equal(metadata.exif, undefined);
  assert.ok(!contains(stripped, "LouezTestCam"));
  assert.ok(stripped.length < animated.length);
});

test("bytes that claim a format but cannot be read are refused", async () => {
  const broken = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff, 0x00]);
  await assert.rejects(stripImageMetadata(broken), UnreadableImageError);
});

test("bytes of no image format are left to the checks that refuse them", async () => {
  const text = new TextEncoder().encode("not an image");
  assert.equal(await stripImageMetadata(text), text);
});

test("a JPEG whose EXIF is readable but whose pixels are not is refused", async () => {
  // The fixture's blocks, with its scan cut short of any decodable data.
  const scan = Buffer.from(FIXTURE).indexOf("\xff\xda", 0, "latin1");
  const broken = new Uint8Array(
    Buffer.concat([Buffer.from(FIXTURE).subarray(0, scan), Buffer.from([0xff, 0xd9])]),
  );
  await assert.rejects(stripImageMetadata(broken), UnreadableImageError);
});
