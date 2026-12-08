import assert from "node:assert/strict";
import { test } from "node:test";
import { render } from "@react-email/render";

import { CtaButton } from "./cta-button";

const buttonHtml = async (primaryColor?: string) => {
  const html = await render(
    CtaButton({
      href: "https://example.com/reservation",
      label: "View my reservation",
      primaryColor,
    }),
  );
  return html.slice(html.indexOf("<table"));
};

test("Outlook pads and paints the button's cell, which it does not do for a link", async () => {
  const html = await buttonHtml("#0e7490");
  const cell = /<td[^>]*bgcolor="#0e7490"[^>]*>/.exec(html)?.[0];
  assert.ok(cell, "the cell carries the colour as an attribute");
  assert.match(cell, /mso-padding-alt:12px 20px/, "Outlook's own padding on the cell");
  assert.match(cell, /background-color:#0e7490/);
  assert.match(cell, /border-radius:8px/);
});

test("every other client pads the link itself, so the whole button stays clickable", async () => {
  const html = await buttonHtml("#0e7490");
  const link = /<a[^>]*href="https:\/\/example\.com\/reservation"[^>]*>/.exec(html)?.[0];
  assert.ok(link);
  assert.match(link, /display:inline-block/);
  assert.match(link, /padding:12px 20px/);
  assert.match(link, /background-color:#0e7490/);
  assert.match(link, /color:#ffffff/, "white text on a dark colour");
  assert.match(link, /text-decoration:none/);
  assert.match(html, />View my reservation<\/a>/);
  // No zero padding left for Outlook on the link, as the shared button wrote it.
  assert.doesNotMatch(link, /mso-padding-alt:0/);
});

test("a light brand colour gets dark text, and no colour falls back to the default", async () => {
  const light = await buttonHtml("#fde047");
  assert.match(light, /bgcolor="#fde047"/);
  assert.match(light, /<a[^>]*color:#000000/);

  const fallback = await buttonHtml();
  assert.match(fallback, /<td[^>]*bgcolor="#[0-9a-fA-F]{6}"/);
});
