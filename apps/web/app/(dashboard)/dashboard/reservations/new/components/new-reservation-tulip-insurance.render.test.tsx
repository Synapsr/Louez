import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { NextIntlClientProvider } from "next-intl";

import { mount } from "@/lib/testing/dom";
import messages from "@/messages/en.json";

import {
  NewReservationInsuranceControl,
  type NewReservationTulipInsurance,
} from "./new-reservation-tulip-insurance";

// The insurance row of the summary (creation and edit): a quote that failed is
// said with its reason, also when the amount shown is the one stored before,
// and a consequence of saving (an edit's started period) is said under it.

const words = messages.dashboard.reservations.manualForm.tulipInsurance;

const insurance = (patch: Partial<NewReservationTulipInsurance>): NewReservationTulipInsurance => ({
  canChoose: true,
  insurableCount: 2,
  isInsured: () => true,
  onToggle: () => {},
  onSetAll: () => {},
  display: { state: "amount", insuredCount: 2, amount: 12, estimated: false },
  quoteErrorMessage: null,
  ...patch,
});

let unmount: (() => void) | null = null;
afterEach(() => {
  unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

const render = (props: Parameters<typeof NewReservationInsuranceControl>[0]) => {
  const view = mount(
    <NextIntlClientProvider locale="en" timeZone="Europe/Paris" messages={messages}>
      <NewReservationInsuranceControl {...props} />
    </NextIntlClientProvider>,
  );
  unmount = view.unmount;
  return view.container.textContent?.replace(/\s+/g, " ") ?? "";
};

test("a stored amount shown after a failed recalculation says it could not be recalculated, with the reason", () => {
  const text = render({ insurance: insurance({ quoteErrorMessage: "Quote refused." }) });
  assert.ok(text.includes(`${words.recalcFailed} Quote refused.`), text);
});

test("without any amount, the reason alone is said", () => {
  const text = render({
    insurance: insurance({
      display: { state: "unavailable", insuredCount: 2 },
      quoteErrorMessage: "Quote refused.",
    }),
  });
  assert.ok(text.includes("Quote refused."), text);
  assert.ok(!text.includes(words.recalcFailed), text);
});

test("a started period: the warning is said, also when no product can be chosen any more", () => {
  const withProducts = render({
    insurance: insurance({ canChoose: false }),
    lockedLabel: words.pastStartLocked,
    warning: words.pastStartRemoves,
  });
  assert.ok(withProducts.includes(words.pastStartRemoves), withProducts);
  unmount?.();
  unmount = null;

  const withoutProducts = render({
    insurance: insurance({ insurableCount: 0, display: { state: "none" } }),
    warning: words.pastStartRemoves,
  });
  assert.ok(withoutProducts.includes(words.pastStartRemoves), withoutProducts);
});

test("no insurable product and nothing to warn about: nothing is shown", () => {
  const text = render({ insurance: insurance({ insurableCount: 0, display: { state: "none" } }) });
  assert.equal(text, "");
});
