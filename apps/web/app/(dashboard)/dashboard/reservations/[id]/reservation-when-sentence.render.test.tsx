import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { NextIntlClientProvider } from "next-intl";

import { mount } from "@/lib/testing/dom";
import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import deMessages from "@/messages/de.json";
import enMessages from "@/messages/en.json";
import frMessages from "@/messages/fr.json";
import jaMessages from "@/messages/ja.json";
import koMessages from "@/messages/ko.json";
import nlMessages from "@/messages/nl.json";
import ptMessages from "@/messages/pt.json";
import zhMessages from "@/messages/zh.json";

import {
  ReservationPageProvider,
  type ReservationPageContextValue,
} from "./reservation-page-context";
import { WhenSentence } from "./reservation-reading-sections";
import { useCounterFormat } from "./use-counter-format";

// The reservation page says when in one sentence: each date short, with its
// day of the week, in the store's zone, and in full on hover and to a screen
// reader (`<time title>`), its instant for the machine (`dateTime`).

const NOW = new Date("2026-08-01T08:00:00.000Z");
// Friday 4 September 09:00 to Sunday 6 September 18:00, in Paris.
const START = "2026-09-04T07:00:00.000Z";
const END = "2026-09-06T16:00:00.000Z";

const messagesByLocale = {
  en: enMessages,
  fr: frMessages,
  de: deMessages,
  nl: nlMessages,
  pt: ptMessages,
  ja: jaMessages,
  ko: koMessages,
  zh: zhMessages,
};
type TestLocale = keyof typeof messagesByLocale;

const reservation = {
  status: "confirmed",
  startDate: START,
  endDate: END,
  pickedUpAt: null,
  returnedAt: null,
  outboundMethod: "store",
  returnMethod: "store",
  deliveryAddress: null,
  returnAddress: null,
  pickupLocationSnapshot: null,
  returnLocationSnapshot: null,
};

const Sentence = () => {
  const format = useCounterFormat({ now: NOW, timezone: "Europe/Paris", currency: "EUR" });
  // The sentence reads the reservation, its format and the read-only flag alone.
  const page = { reservation, format, readOnly: true } as unknown as ReservationPageContextValue;
  return (
    <ReservationPageProvider value={page}>
      <WhenSentence showStoreLocations={false} storeName="Cycles Loire" />
    </ReservationPageProvider>
  );
};

const renderSentence = (locale: TestLocale) =>
  mount(
    <PublicEnvProvider
      config={publicEnvSchema.parse({
        NEXT_PUBLIC_APP_URL: "https://app.louez.test",
        NEXT_PUBLIC_APP_DOMAIN: "louez.test",
      })}
    >
      <NextIntlClientProvider
        locale={locale}
        timeZone="Europe/Paris"
        now={NOW}
        messages={messagesByLocale[locale]}
      >
        <Sentence />
      </NextIntlClientProvider>
    </PublicEnvProvider>,
  );

const dates = (container: HTMLElement) =>
  Array.from(container.querySelectorAll("#when time")).map((time) => ({
    dateTime: time.getAttribute("dateTime"),
    title: time.getAttribute("title"),
    text: time.textContent,
  }));

let unmount: (() => void) | undefined;
afterEach(() => {
  unmount?.();
  unmount = undefined;
});

const EXPECTED: Record<TestLocale, Array<[title: string, text: string]>> = {
  en: [
    ["Friday, September 4, 2026 at 9:00 AM", "Fri, Sep 4 at 9:00 AM"],
    ["Sunday, September 6, 2026 at 6:00 PM", "Sun, Sep 6 at 6:00 PM"],
  ],
  fr: [
    ["vendredi 4 septembre 2026 à 09:00", "ven. 4 sept. à 09:00"],
    ["dimanche 6 septembre 2026 à 18:00", "dim. 6 sept. à 18:00"],
  ],
  de: [
    ["Freitag 4 September 2026 um 09:00", "Fr. 4 Sep. um 09:00"],
    ["Sonntag 6 September 2026 um 18:00", "So. 6 Sep. um 18:00"],
  ],
  nl: [
    ["vrijdag 4 september 2026 om 09:00", "vri 4 sep. om 09:00"],
    ["zondag 6 september 2026 om 18:00", "zon 6 sep. om 18:00"],
  ],
  pt: [
    ["sexta-feira 4 setembro 2026 às 09:00", "sex 4 set às 09:00"],
    ["domingo 6 setembro 2026 às 18:00", "dom 6 set às 18:00"],
  ],
  ja: [
    ["2026年9月4日金曜日 09:00", "09/04 (金) 09:00"],
    ["2026年9月6日日曜日 18:00", "09/06 (日) 18:00"],
  ],
  ko: [
    ["2026년 9월 4일 금요일 09:00", "09/04 (금) 09:00"],
    ["2026년 9월 6일 일요일 18:00", "09/06 (일) 18:00"],
  ],
  zh: [
    ["2026年9月4日 星期五 09:00", "09/04 (周五) 09:00"],
    ["2026年9月6日 星期日 18:00", "09/06 (周日) 18:00"],
  ],
};

for (const locale of Object.keys(EXPECTED) as TestLocale[]) {
  test(`${locale}: each date reads short with its day, in full on hover`, () => {
    const view = renderSentence(locale);
    unmount = view.unmount;
    assert.deepEqual(dates(view.container), [
      { dateTime: START, title: EXPECTED[locale][0]?.[0], text: EXPECTED[locale][0]?.[1] },
      { dateTime: END, title: EXPECTED[locale][1]?.[0], text: EXPECTED[locale][1]?.[1] },
    ]);
  });
}

test("a return the same day says its hour, still dated in full on hover", () => {
  reservation.endDate = "2026-09-04T16:00:00.000Z";
  try {
    const view = renderSentence("en");
    unmount = view.unmount;
    assert.deepEqual(
      dates(view.container).map(({ title, text }) => [title, text]),
      [
        ["Friday, September 4, 2026 at 9:00 AM", "Fri, Sep 4 at 9:00 AM"],
        ["Friday, September 4, 2026 at 6:00 PM", "6:00 PM"],
      ],
    );
  } finally {
    reservation.endDate = END;
  }
});
