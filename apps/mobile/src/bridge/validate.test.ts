import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { MAX_CHUNK_BASE64_LENGTH } from "./envelope";
import { LOUEZ_NATIVE_MAX_PRINT_HTML_LENGTH } from "./protocol";
import { readBridgeMessage } from "./validate";

const transferId = "0123456789abcdef0123456789abcdef";
const req = (type: string, params: unknown, extra: Record<string, unknown> = {}) =>
  JSON.stringify({ channel: "louez", id: "req_1", type, params, ...extra });
const signal = (type: string, params: unknown) =>
  JSON.stringify({ channel: "louez-shell", type, params });

const accepted = (type: string, params: unknown) => {
  const message = readBridgeMessage(req(type, params));
  assert.equal(message?.kind, "request", `${type} ${JSON.stringify(params)}`);
  return message;
};
const refused = (type: string, params: unknown) => {
  assert.deepEqual(
    readBridgeMessage(req(type, params)),
    { kind: "invalid", id: "req_1", code: "invalid_params" },
    `${type} ${JSON.stringify(params)}`,
  );
};

const page = {
  path: "/dashboard/reservations",
  title: "Réservations",
  signedIn: true,
  userId: "usr_1",
  storeId: "st_1",
  storeUrl: "https://shop.louez.io",
  theme: "dark",
  locale: "fr",
  background: "#161513",
};

describe("readBridgeMessage: envelope of a request", () => {
  it("ignores what is not a message", () => {
    for (const body of ["", "nope", "[]", "null", '"x"', JSON.stringify({ channel: "other" })]) {
      assert.equal(readBridgeMessage(body), null, body);
    }
  });

  it("refuses a request without a usable id or with extra keys", () => {
    assert.deepEqual(
      readBridgeMessage(JSON.stringify({ channel: "louez", type: "haptics", params: {} })),
      {
        kind: "invalid",
        id: null,
        code: "invalid_params",
      },
    );
    assert.deepEqual(readBridgeMessage(req("haptics", { style: "light" }, { extra: 1 })), {
      kind: "invalid",
      id: "req_1",
      code: "invalid_params",
    });
    assert.deepEqual(readBridgeMessage(req("haptics", { style: "light" }, { id: "bad id!" })), {
      kind: "invalid",
      id: null,
      code: "invalid_params",
    });
  });

  it("answers unknown requests `unsupported`", () => {
    assert.deepEqual(readBridgeMessage(req("camera.open", {})), {
      kind: "invalid",
      id: "req_1",
      code: "unsupported",
    });
  });
});

describe("readBridgeMessage: requests", () => {
  it("haptics", () => {
    assert.deepEqual(accepted("haptics", { style: "success" }), {
      kind: "request",
      request: { id: "req_1", type: "haptics", params: { style: "success" } },
    });
    refused("haptics", { style: "buzz" });
    refused("haptics", {});
    refused("haptics", { style: "light", extra: true });
  });

  it("share", () => {
    accepted("share", { url: "https://shop.louez.io/p/1", title: "Ma boutique" });
    accepted("share", { text: "Bonjour" });
    refused("share", {});
    refused("share", { title: "only a title" });
    refused("share", { url: "http://shop.louez.io" });
    refused("share", { url: "javascript:alert(1)" });
    refused("share", { text: "x".repeat(5001) });
  });

  it("browser.open and browser.authSession", () => {
    accepted("browser.open", { url: "https://docs.louez.io", presentation: "inApp" });
    accepted("browser.open", { url: "https://docs.louez.io", presentation: "system" });
    refused("browser.open", { url: "https://docs.louez.io" });
    refused("browser.open", { url: "https://docs.louez.io", presentation: "tab" });
    refused("browser.open", { url: "https://user@evil.example", presentation: "inApp" });
    for (const url of [
      "https://evil.example\\@docs.louez.io",
      "https://a@b@docs.louez.io",
      "https://docs.louez.io\u0000/x",
      "https://docs%2elouez.io/",
      "https:docs.louez.io",
      "https://docs.louez.io:70000/",
      "http://docs.louez.io/",
    ]) {
      refused("browser.open", { url, presentation: "inApp" });
      refused("browser.authSession", { url });
      refused("share", { url });
    }
    accepted("browser.authSession", { url: "https://connect.stripe.com/setup/e/acct_1/x" });
    refused("browser.authSession", { url: "louez://native-return" });
  });

  it("push and settings take no parameter", () => {
    for (const type of ["push.getStatus", "push.requestPermission", "app.openSettings"]) {
      accepted(type, {});
      refused(type, { prompt: true });
    }
  });

  it("file transfers", () => {
    accepted("file.chunk.start", {
      filename: "contrat.pdf",
      mimeType: "application/pdf",
      totalBytes: 1024,
    });
    accepted("file.chunk.start", {
      filename: "export.csv",
      mimeType: "text/csv; charset=utf-8",
      totalBytes: 10,
    });
    refused("file.chunk.start", { filename: "page.html", mimeType: "text/html", totalBytes: 10 });
    refused("file.chunk.start", { filename: "x.svg", mimeType: "image/svg+xml", totalBytes: 10 });
    refused("file.chunk.start", {
      filename: "../x.pdf",
      mimeType: "application/pdf",
      totalBytes: 10,
    });
    refused("file.chunk.start", {
      filename: "x.pdf",
      mimeType: "application/pdf",
      totalBytes: 50 * 1024 * 1024 + 1,
    });
    refused("file.chunk.start", { filename: "x.pdf", mimeType: "application/pdf" });

    accepted("file.chunk.append", { transferId, index: 0, data: "JVBERi0=" });
    accepted("file.chunk.append", {
      transferId,
      index: 99,
      data: "A".repeat(MAX_CHUNK_BASE64_LENGTH),
    });
    refused("file.chunk.append", { transferId, index: 100, data: "AAAA" });
    refused("file.chunk.append", {
      transferId,
      index: 0,
      data: "A".repeat(MAX_CHUNK_BASE64_LENGTH + 4),
    });
    refused("file.chunk.append", { transferId, index: -1, data: "AAAA" });
    refused("file.chunk.append", { transferId, index: 0, data: "not base64" });
    refused("file.chunk.append", { transferId: "../../x", index: 0, data: "AAAA" });

    accepted("file.chunk.abort", { transferId });
    accepted("file.open", { transferId, mode: "preview" });
    accepted("file.open", { transferId, mode: "share" });
    refused("file.open", { transferId, mode: "print" });
  });

  it("print", () => {
    accepted("print", { transferId });
    accepted("print", { html: "<h1>Bon de préparation</h1>", title: "Préparation" });
    accepted("print", { html: "<p>x</p>" });
    refused("print", { html: "" });
    assert.deepEqual(
      readBridgeMessage(req("print", { html: "x".repeat(LOUEZ_NATIVE_MAX_PRINT_HTML_LENGTH + 1) })),
      {
        kind: "invalid",
        id: "req_1",
        code: "too_large",
      },
    );
    refused("print", { transferId, html: "<p>x</p>" });
  });
});

describe("readBridgeMessage: shell signals", () => {
  it("reads the page signal", () => {
    assert.deepEqual(readBridgeMessage(signal("page", page)), {
      kind: "signal",
      signal: { type: "page", params: page },
    });
    const signedOut = {
      ...page,
      signedIn: false,
      userId: null,
      storeId: null,
      storeUrl: null,
      path: "/login",
    };
    assert.deepEqual(readBridgeMessage(signal("page", signedOut)), {
      kind: "signal",
      signal: { type: "page", params: signedOut },
    });
  });

  it("ignores extra keys of a newer page", () => {
    assert.deepEqual(readBridgeMessage(signal("page", { ...page, density: "compact" })), {
      kind: "signal",
      signal: { type: "page", params: page },
    });
  });

  it("drops malformed signals", () => {
    for (const params of [
      { ...page, path: "dashboard" },
      { ...page, signedIn: "yes" },
      { ...page, theme: "sepia" },
      { ...page, locale: "fr; drop" },
      { ...page, background: "url(javascript:x)" },
      { ...page, storeUrl: "http://shop.example" },
      { ...page, storeId: undefined },
    ]) {
      assert.equal(readBridgeMessage(signal("page", params)), null, JSON.stringify(params));
    }
    assert.equal(readBridgeMessage(signal("badge", { pendingReservations: -1 })), null);
    assert.equal(readBridgeMessage(signal("badge", { pendingReservations: 1.5 })), null);
    assert.equal(readBridgeMessage(signal("appBadge", { pendingReservations: -1 })), null);
    assert.equal(readBridgeMessage(signal("appBadge", {})), null);
    assert.equal(readBridgeMessage(signal("chrome", { tabBarHidden: 1 })), null);
    assert.equal(readBridgeMessage(signal("unknown", {})), null);
  });

  it("reads the small signals", () => {
    assert.deepEqual(readBridgeMessage(signal("chrome", { tabBarHidden: true })), {
      kind: "signal",
      signal: { type: "chrome", params: { tabBarHidden: true } },
    });
    assert.deepEqual(readBridgeMessage(signal("overlay", { open: false }))?.kind, "signal");
    assert.deepEqual(readBridgeMessage(signal("scroll", { atTop: true }))?.kind, "signal");
    assert.deepEqual(
      readBridgeMessage(signal("badge", { pendingReservations: 3 }))?.kind,
      "signal",
    );
    assert.deepEqual(readBridgeMessage(signal("appBadge", { pendingReservations: 7 })), {
      kind: "signal",
      signal: { type: "appBadge", params: { pendingReservations: 7 } },
    });
  });
});

describe("development origin", () => {
  it("accepts the local server's exact origin only when allowed", () => {
    const body = req("browser.open", { url: "http://localhost:3000/help", presentation: "inApp" });
    assert.equal(readBridgeMessage(body)?.kind, "invalid");
    assert.equal(
      readBridgeMessage(body, { allowHttpOrigin: "http://localhost:3000" })?.kind,
      "request",
    );
    const other = req("browser.open", {
      url: "http://localhost:30001/help",
      presentation: "inApp",
    });
    assert.equal(
      readBridgeMessage(other, { allowHttpOrigin: "http://localhost:3000" })?.kind,
      "invalid",
    );
  });
});
