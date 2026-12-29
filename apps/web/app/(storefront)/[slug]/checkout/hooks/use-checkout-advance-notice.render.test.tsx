import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { act } from "react";

import { NextIntlClientProvider, useTranslations } from "next-intl";

import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { mount } from "@/lib/testing/dom";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import en from "@/messages/en.json";
import fr from "@/messages/fr.json";

import { useCheckoutAdvanceNotice } from "./use-checkout-advance-notice";

// The checkout's advance notice names the store's notice in words, the one
// the server answered with included.

const HOUR = 60;
const DAY = 24 * HOUR;
const NOW = new Date("2030-06-03T07:00:00.000Z");
const CATALOGS = { en, fr };

let unmount = () => {};
let reportServerIssue: ReturnType<typeof useCheckoutAdvanceNotice>["reportServerIssue"];
beforeEach(() => mock.timers.enable({ apis: ["Date"], now: NOW }));
afterEach(() => {
  unmount();
  unmount = () => {};
  mock.timers.reset();
});

const Guidance = ({ advanceNoticeMinutes }: { advanceNoticeMinutes: number }) => {
  const t = useTranslations("storefront.checkout");
  const advanceNotice = useCheckoutAdvanceNotice({
    // An hour from now: inside any notice of more than an hour.
    startDate: new Date(NOW.getTime() + HOUR * 60_000).toISOString(),
    advanceNoticeMinutes,
    timezone: "Europe/Paris",
  });
  reportServerIssue = advanceNotice.reportServerIssue;
  const { issue } = advanceNotice;
  return (
    <p>
      {issue &&
        t("advanceNotice.guidance", { duration: issue.duration, minimum: issue.minimumStart })}
    </p>
  );
};

/** The checkout's guidance, as `locale` shows it. */
const guidanceIn = (locale: keyof typeof CATALOGS, advanceNoticeMinutes: number) => {
  unmount();
  ({ unmount } = mount(
    <PublicEnvProvider
      config={publicEnvSchema.parse({
        NEXT_PUBLIC_APP_URL: "https://app.louez.test",
        NEXT_PUBLIC_APP_DOMAIN: "louez.test",
      })}
    >
      <NextIntlClientProvider locale={locale} timeZone="Europe/Paris" messages={CATALOGS[locale]}>
        <Guidance advanceNoticeMinutes={advanceNoticeMinutes} />
      </NextIntlClientProvider>
    </PublicEnvProvider>,
  ));
  return () => document.querySelector("p")?.textContent ?? "";
};

test("the advance notice reads in words, one day or several", () => {
  assert.match(
    guidanceIn("en", 2 * DAY)(),
    /^This store requires at least 2 days of advance notice\. Choose a start time from /,
  );
  assert.match(guidanceIn("en", DAY)(), /^This store requires at least 1 day of advance notice\. /);
  assert.match(
    guidanceIn("fr", 2 * DAY)(),
    /^Cette boutique demande un délai de prévenance d'au moins 2 jours\. Choisissez un début à partir du /,
  );
  assert.match(
    guidanceIn("fr", DAY)(),
    /^Cette boutique demande un délai de prévenance d'au moins 1 jour\. /,
  );
});

test("the notice the server answered with reads in words too, in hours", () => {
  for (const [locale, oneHour, threeHours] of [
    ["en", /at least 1 hour of advance notice\./, /at least 3 hours of advance notice\./],
    ["fr", /d'au moins 1 heure\./, /d'au moins 3 heures\./],
  ] as const) {
    const guidance = guidanceIn(locale, 2 * HOUR);
    act(() => reportServerIssue({ advanceNoticeMinutes: HOUR }));
    assert.match(guidance(), oneHour);
    act(() => reportServerIssue({ advanceNoticeMinutes: 3 * HOUR }));
    assert.match(guidance(), threeHours);
  }
});
