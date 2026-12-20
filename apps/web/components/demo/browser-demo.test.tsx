import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { NextIntlClientProvider } from "next-intl";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { browserCatalog } from "@/lib/demo/browser-catalog";
import { createDemoPeriod } from "@/lib/landing-demos/fixtures";
import messages from "@/messages/de.json";

Object.assign(globalThis, { React });
mock.module("./use-browser-demo-analytics", {
  namedExports: { useBrowserDemoAnalytics: () => () => {} },
});
mock.module("@/components/landing-demos/features/storefront-product-demo", {
  namedExports: { StorefrontProductDemo: () => null },
});

test("the browser demo keeps the active language on signup, exit and change of trade", async () => {
  const { BrowserDemo } = await import("./browser-demo");
  const html = renderToStaticMarkup(
    <NextIntlClientProvider locale="de" timeZone="Europe/Paris" messages={messages}>
      <BrowserDemo
        trade="velo"
        catalog={browserCatalog("velo", "de")}
        period={createDemoPeriod()}
      />
    </NextIntlClientProvider>,
  );
  for (const path of ["/signup", "/login", "/demo"]) {
    assert.ok(html.includes(`href="${path}?locale=de"`), path);
  }
});
