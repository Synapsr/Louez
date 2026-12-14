import assert from "node:assert/strict";
import { test } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";

import messages from "@/messages/fr.json";

import { LoginReeentJoinPanel, type ReeentLaunchCohort } from "./login-reeent-join-panel";

// The panel loueurs sent by reeent see beside the sign-in form: how joining works and the
// launch offer, never Louez's rating, loueur count or customer quote.

const render = (cohort: ReeentLaunchCohort | null) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="fr" timeZone="Europe/Paris" messages={messages}>
      <LoginReeentJoinPanel cohort={cohort} />
    </NextIntlClientProvider>,
  );

test("the panel walks through the three steps to join reeent, the first being the current one", () => {
  const html = render(null);
  assert.match(html, /aria-label="reeent"/);
  assert.match(html, /Votre matériel, réservable en ligne en trois étapes/);
  assert.match(html, /aria-current="step"[^]*Créez votre compte Louez[^]*Vous êtes ici/);
  assert.match(html, /Complétez la liste/);
  assert.match(html, /En ligne sur reeent/);
});

test("the launch offer shows the live seats left", () => {
  const html = render({ remaining: 983, total: 1000 });
  assert.match(html, /de commission reeent, à vie/);
  assert.match(html, /983 places restantes sur 1\s000/);
  assert.match(html, /aria-valuenow="983"/);
  assert.match(html, /width:98\.3%/);
});

test("no offer without a cohort to promise, nor once it is full", () => {
  assert.doesNotMatch(render(null), /progressbar/);
  assert.doesNotMatch(render({ remaining: 0, total: 1000 }), /progressbar/);
});

test("none of Louez's rating, loueur count or customer quote", () => {
  const html = render({ remaining: 983, total: 1000 });
  const { auth } = messages;
  const figures = [auth.socialProofRating, auth.socialProofTrusted];
  const reviewers = [auth.review1Role, auth.review2Role, auth.review3Role];
  for (const text of [...figures, ...reviewers]) {
    assert.ok(text.length > 0);
    assert.equal(html.includes(text), false, text);
  }
});
