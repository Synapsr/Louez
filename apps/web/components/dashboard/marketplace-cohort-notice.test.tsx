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

test("a store in the launch cohort keeps its offer and its rank", () => {
  const html = render({
    lifetimeFeeWaiverAt: "2026-12-01T09:00:00Z",
    cohortRank: 1,
    remaining: 983,
  });
  assert.match(html, /Offre reeent à vie — 0 € de commission reeent/);
  assert.match(html, /Membre n°1 de la cohorte de lancement/);
  assert.match(html, />0\s€</);
});

test("a store outside the cohort sees the seats left, and nothing once it is full", () => {
  const html = render({ lifetimeFeeWaiverAt: null, cohortRank: null, remaining: 983 });
  assert.match(html, /Offre de lancement/);
  assert.match(html, /encore 983 places avec 0 € de commission reeent à vie/);
  assert.equal(render({ lifetimeFeeWaiverAt: null, cohortRank: null, remaining: 0 }), "");
});

test("an instance that does not bill promises nothing", () => {
  assert.equal(
    render({ lifetimeFeeWaiverAt: "2026-12-01T09:00:00Z", cohortRank: 1, remaining: 983 }, false),
    "",
  );
});
