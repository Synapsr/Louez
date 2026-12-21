import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  decodeBase64,
  isAllowedMimeType,
  isValidFilename,
  matchesFileSignature,
  normalizeMimeType,
  safeFilename,
  utiForMimeType,
} from "./file-helpers";

const bytes = (text: string) => new Uint8Array([...text].map((char) => char.charCodeAt(0)));

describe("file helpers", () => {
  it("allows only the dashboard's file types", () => {
    assert.equal(isAllowedMimeType("application/pdf"), true);
    assert.equal(isAllowedMimeType("TEXT/CSV; charset=utf-8"), true);
    assert.equal(isAllowedMimeType("text/html"), false);
    assert.equal(isAllowedMimeType("image/svg+xml"), false);
    assert.equal(isAllowedMimeType("application/octet-stream"), false);
    assert.equal(normalizeMimeType(" Text/Calendar ;charset=utf-8"), "text/calendar");
  });

  it("checks file names", () => {
    assert.equal(isValidFilename("Contrat LZ-0042.pdf"), true);
    for (const name of ["", "a/b.pdf", "..", "x..pdf", "a\\b", "x".repeat(201), 3]) {
      assert.equal(isValidFilename(name), false, String(name));
    }
    assert.equal(isValidFilename("Facture n°12 #3 (100%).pdf"), true);
    for (const name of [
      "a\u0000.pdf",
      "a\r\nb.pdf",
      "a\tb.pdf",
      "a\u007f.pdf",
      "a\u0085.pdf",
      "a\u009b.pdf",
      "invoice\u202efdp.exe",
      "a\u200eb.pdf",
      "a\u200fb.pdf",
      "a\u2066b\u2069.pdf",
      "a\u061cb.pdf",
      "a\u2028b.pdf",
    ]) {
      assert.equal(isValidFilename(name), false, JSON.stringify(name));
    }
  });

  it("decodes base64 like Buffer", () => {
    for (const text of ["", "a", "ab", "abc", "abcd", "Réservation ✓"]) {
      const encoded = Buffer.from(text).toString("base64");
      if (!encoded) continue;
      assert.deepEqual(Buffer.from(decodeBase64(encoded)), Buffer.from(text));
    }
    assert.throws(() => decodeBase64("abc"));
    assert.throws(() => decodeBase64("ab!d"));
  });

  it("checks the first bytes against the declared type", () => {
    assert.equal(matchesFileSignature(bytes("%PDF-1.7\n"), "application/pdf"), true);
    assert.equal(matchesFileSignature(bytes("<html><script>"), "application/pdf"), false);
    assert.equal(matchesFileSignature(bytes("PK\x03\x04rest"), "application/zip"), true);
    assert.equal(matchesFileSignature(bytes("\uFEFF BEGIN:VCALENDAR"), "text/calendar"), false);
    assert.equal(
      matchesFileSignature(
        new Uint8Array([0xef, 0xbb, 0xbf, ...bytes("BEGIN:VCALENDAR")]),
        "text/calendar",
      ),
      true,
    );
    assert.equal(matchesFileSignature(bytes("Nom;Prénom\n"), "text/csv"), true);
    assert.equal(matchesFileSignature(bytes("  <!DOCTYPE html>"), "text/csv"), false);
    assert.equal(matchesFileSignature(bytes('[{"id":1}]'), "application/json"), true);
    assert.equal(
      matchesFileSignature(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), "image/jpeg"),
      true,
    );
    assert.equal(matchesFileSignature(new Uint8Array(), "application/pdf"), false);
  });

  it("names shared files with their type's extension", () => {
    assert.equal(safeFilename("Contrat LZ-42", "application/pdf"), "Contrat LZ-42.pdf");
    assert.equal(safeFilename("export.csv", "text/csv"), "export.csv");
    assert.equal(safeFilename("photo.jpeg", "image/jpeg"), "photo.jpeg");
    assert.equal(safeFilename("../a:b", "application/pdf"), "a-b.pdf");
    assert.equal(safeFilename("   ", "text/calendar"), "louez.ics");
    assert.equal(safeFilename("Facture #12 (100%)", "application/pdf"), "Facture -12 (100-).pdf");
    assert.equal(safeFilename("invoice\u202efdp.exe", "application/pdf"), "invoicefdp.exe.pdf");
    assert.equal(safeFilename("a\u0000\u0085b\u2069", "text/csv"), "ab.csv");
    assert.equal(safeFilename("\u202e\u200f", "text/csv"), "louez.csv");
    assert.equal(utiForMimeType("application/pdf"), "com.adobe.pdf");
  });
});
