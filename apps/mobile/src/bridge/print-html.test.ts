import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { printContentSecurityPolicy, sanitizePrintHtml } from "./print-html";

const origin = "https://app.louez.io";
const PREFIX = `<!DOCTYPE html><meta http-equiv="Content-Security-Policy" content="${printContentSecurityPolicy(origin)}">`;
const clean = (html: string) => {
  const out = sanitizePrintHtml(html, origin);
  assert.ok(out.startsWith(PREFIX), out);
  return out.slice(PREFIX.length);
};

describe("sanitizePrintHtml", () => {
  it("puts a strict policy first, in standards mode", () => {
    assert.equal(
      printContentSecurityPolicy(origin),
      "default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; " +
        "img-src https://app.louez.io data:; font-src https://app.louez.io data:; " +
        "base-uri 'none'; form-action 'none'",
    );
    assert.equal(
      clean('<!doctype html><html lang="fr"><head><title>R-12</title></head><body>x</body></html>'),
      '<html lang="fr"><head><title>R-12</title></head><body>x</body></html>',
    );
  });

  it("keeps the printed content and its styles", () => {
    const page =
      "<html><head><style>@media print{.x{display:none}}</style></head>" +
      '<body><h1 class="t">Contrat</h1><img src="https://app.louez.io/files/logo.png" alt="Logo">' +
      "<p>Matériel : 2 vélos — 40 € on site</p><table><tr><td>a</td></tr></table></body></html>";
    assert.equal(clean(page), page);
  });

  it("removes what runs, embeds, navigates or submits", () => {
    assert.equal(
      clean(
        '<p>a</p><script src="x.js"></script><script>alert(1)</script >' +
          '<iframe src="https://evil.example"><p>in</p></iframe>' +
          '<object data="x"><embed src="y"></object><embed src="z">' +
          '<meta http-equiv="refresh" content="0;url=https://evil.example">' +
          '<base href="https://evil.example/"><link rel="stylesheet" href="https://evil.example/x.css">' +
          '<form action="https://evil.example"><input value="kept"></form>' +
          "<frameset><frame src=x></frameset><p>b</p>",
      ),
      '<p>a</p><input value="kept"><p>b</p>',
    );
  });

  it("removes an unclosed script with the rest of the document", () => {
    assert.equal(clean("<p>a</p><script>alert(1)<p>b</p>"), "<p>a</p>");
  });

  it("removes event attributes, however they are written", () => {
    assert.equal(
      clean(
        '<img src="x" onerror="alert(1)"><img src=x ONLOAD=alert(1)>' +
          '<img src="x"onerror=alert(1)><img/onerror=alert(1)/src=x>' +
          '<svg onload=\'alert(1)\'></svg><div title="a>b" onclick="x">t</div>',
      ),
      // An unquoted value runs to a space or `>`: `/src=x` belongs to `onerror`.
      '<img src="x" ><img src=x ><img src="x"><img/>' + '<svg ></svg><div title="a>b" >t</div>',
    );
  });

  it("does not touch text that looks like an attribute", () => {
    assert.equal(clean("<p>Remise onsite=oui</p>"), "<p>Remise onsite=oui</p>");
  });

  it("does not let a removal join two halves into a tag", () => {
    const out = clean("<scr<script></script>ipt>alert(1)</scr<script></script>ipt>");
    assert.ok(!/<script/i.test(out), out);
    const nested = clean("<me<meta>ta http-equiv=refresh content=0;url=x>");
    assert.ok(!/<meta/i.test(nested), nested);
    const attribute = clean('<img src=x o<script></script>nerror="alert(1)">');
    assert.ok(!/onerror/i.test(attribute), attribute);
  });

  it("stays fast on a crafted document", () => {
    const started = Date.now();
    clean(`${"<a ".repeat(100_000)}${'"'.repeat(1001)}${"<a".repeat(100_000)}`);
    assert.ok(Date.now() - started < 2000);
  });
});
