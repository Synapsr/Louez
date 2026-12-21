import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, describe, test } from "node:test";
import { NextIntlClientProvider } from "next-intl";

import type { DepositReturnFollowUp } from "@louez/api/contracts/deposit-returns";

import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { mount } from "@/lib/testing/dom";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import enMessages from "@/messages/en.json";
import frMessages from "@/messages/fr.json";

import { DepositReturnFollowUpCard } from "./deposit-return-follow-up-card";
import { depositReturnRows } from "./util.deposit-return";

// A returned rental's deposit on the reservation page: its due date, whether it
// is late, and its breakdown as the API counts it, in the store's words.

const OVERDUE: DepositReturnFollowUp = {
  status: "overdue",
  currency: "EUR",
  heldOnCard: "0.00",
  collected: "500.00",
  retained: "120.00",
  returned: "100.00",
  remaining: "280.00",
  returnedAt: new Date("2026-11-10T15:00:00Z"),
  dueAt: new Date("2026-11-24T15:00:00Z"),
  daysOverdue: 3,
  deadlineDays: 14,
};

let unmount: (() => void) | null = null;
afterEach(() => {
  unmount?.();
  unmount = null;
});

const render = (followUp: DepositReturnFollowUp, locale: "en" | "fr" = "en") => {
  const mounted = mount(
    <PublicEnvProvider
      config={publicEnvSchema.parse({
        NEXT_PUBLIC_APP_URL: "https://app.louez.test",
        NEXT_PUBLIC_APP_DOMAIN: "louez.test",
      })}
    >
      <NextIntlClientProvider
        locale={locale}
        timeZone="Europe/Paris"
        messages={locale === "en" ? enMessages : frMessages}
      >
        <DepositReturnFollowUpCard followUp={followUp} timezone="Europe/Paris" />
      </NextIntlClientProvider>
    </PublicEnvProvider>,
  );
  unmount = mounted.unmount;
  return mounted.container;
};

const text = (container: HTMLElement) => container.textContent?.replace(/\s+/g, " ") ?? "";
const rows = (container: HTMLElement) =>
  [...container.querySelectorAll("dl > div")].map((row) =>
    [
      row.querySelector("dt")?.textContent,
      row.querySelector("dd")?.textContent?.replace(/\s/g, " "),
    ].join(": "),
  );

describe("the deposit return card", () => {
  test("an overdue deposit says how late it is, by when it was due, and what is left", () => {
    const container = render(OVERDUE);
    const shown = text(container);
    assert.match(shown, /Deposit return/);
    assert.match(shown, /3 days late/);
    assert.match(shown, /To give back by Nov 24, 2026, 14 days after the return on Nov 10, 2026\./);
    assert.deepEqual(rows(container), [
      "Collected: €500.00",
      "Kept for damages: -€120.00",
      "Already returned: -€100.00",
      "Left to return: €280.00",
    ]);
    assert.match(shown, /Louez never refunds on its own/);
    assert.equal(
      container.querySelector("[data-deposit-return]")?.getAttribute("data-deposit-return"),
      "overdue",
    );
  });

  test("a card hold shows apart, never as money to give back; a settled deposit asks nothing", () => {
    const container = render({
      ...OVERDUE,
      status: "settled",
      heldOnCard: "300.00",
      collected: "0.00",
      retained: "0.00",
      returned: "0.00",
      remaining: "0.00",
      daysOverdue: 0,
    });
    assert.deepEqual(rows(container), [
      "Card hold (not collected): €300.00",
      "Collected: €0.00",
      "Left to return: €0.00",
    ]);
    assert.match(text(container), /Settled/);
    assert.doesNotMatch(text(container), /never refunds/);
  });

  test("in French, in the store's words", () => {
    const container = render({ ...OVERDUE, status: "due", daysOverdue: 0 }, "fr");
    const shown = text(container);
    assert.match(shown, /Restitution de la caution/);
    assert.match(shown, /À rendre le 24 nov\. 2026/);
    assert.match(shown, /Reste à rendre/);
  });
});

describe("the card's lines", () => {
  test("what was kept and given back show only when there is some, what is left always last", () => {
    assert.deepEqual(
      depositReturnRows({
        heldOnCard: "0.00",
        collected: "300.00",
        retained: "0.00",
        returned: "0.00",
        remaining: "300.00",
      }).map((row) => [row.key, row.deducted]),
      [
        ["collected", false],
        ["remaining", false],
      ],
    );
    assert.deepEqual(
      depositReturnRows(OVERDUE).map((row) => row.key),
      ["collected", "retained", "returned", "remaining"],
    );
  });
});
