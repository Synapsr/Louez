import assert from "node:assert/strict";
import { test } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";

import { InstanceProvider } from "@/components/instance-provider";
import messages from "@/messages/fr.json";

import {
  MarketplaceCohortNotice,
  type MarketplaceCohortNoticeProps,
} from "./marketplace-cohort-notice";

const render = (props: MarketplaceCohortNoticeProps, billingEnabled = true) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="fr" timeZone="Europe/Paris" messages={messages}>
      <InstanceProvider
        config={{
          standalone: false,
          emailConfigured: true,
          googleAuthConfigured: true,
          billingEnabled,
        }}
      >
        <MarketplaceCohortNotice {...props} />
      </InstanceProvider>
    </NextIntlClientProvider>,
  );

// A member's offer and rank are the badge beside reeent's name (`MarketplaceLifetimeBadge`).
test("a store in the launch cohort no longer sees the seats strip", () => {
  assert.equal(render({ lifetimeFeeWaiverAt: "2026-12-01T09:00:00Z", remaining: 983 }), "");
});

test("a store outside the cohort sees the seats left, and nothing once it is full", () => {
  const html = render({ lifetimeFeeWaiverAt: null, remaining: 983 });
  assert.match(html, /Offre de lancement/);
  assert.match(html, /encore 983 places avec 0\s€ de commission reeent à vie/);
  assert.match(html, />0\s€</);
  assert.equal(render({ lifetimeFeeWaiverAt: null, remaining: 0 }), "");
});

test("an instance that does not bill promises nothing", () => {
  assert.equal(render({ lifetimeFeeWaiverAt: null, remaining: 983 }, false), "");
});
