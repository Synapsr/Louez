import assert from "node:assert/strict";
import { test } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";

import { routeNativeLink } from "@/lib/native/link-routing";
import messages from "@/messages/fr.json";

import { MenuPrivacyPolicyRow } from "./menu-privacy-policy-row";

// Apple (5.1.1) and Google want the privacy policy reachable at any time in a
// signed-in app: the Menu tab holds a row to it, opened in place in the tab.

const render = () =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="fr" timeZone="Europe/Paris" messages={messages}>
      <ul>
        <MenuPrivacyPolicyRow />
      </ul>
    </NextIntlClientProvider>,
  );

test("the Menu links the privacy policy under its title", () => {
  const html = render();
  assert.match(html, /<a [^>]*href="\/privacy"[^>]*>.*Politique de confidentialité/);
});

test("the app opens the privacy policy in the Menu tab, not in a browser", () => {
  const html = render();
  // No new window: the app's WebView follows the link itself.
  assert.doesNotMatch(html, /target=/);
  const href = /href="([^"]+)"/.exec(html)?.[1] ?? "";
  assert.deepEqual(routeNativeLink({ href, origin: "https://app.louez.io", download: null }), {
    kind: "page",
  });
});
