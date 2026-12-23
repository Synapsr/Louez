import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { act, useState } from "react";
import { NextIntlClientProvider } from "next-intl";

import type { BilledWindow } from "@louez/utils";

import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { mount } from "@/lib/testing/dom";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import messages from "@/messages/en.json";

import {
  NewReservationSummaryPickupDayUnbilledRow,
  type PickupDayUnbilledSummaryControl,
} from "./new-reservation-summary-pickup-day-unbilled-row";

// "Don't bill the pickup day" in the summary: off, a link that turns it on;
// on, the days billed and a × that bills the pickup day again. What the
// store's rule would decide is said under it, whichever way it is set.

const words = messages.dashboard.reservations.manualForm;
const HINT = words.pickupDayUnbilledRuleWouldBill;

// Picked up on Friday 5 June 2026 in Paris, returned on Sunday: Saturday and Sunday billed.
const billedWindow: BilledWindow = {
  start: new Date("2026-06-05T22:00:00.000Z"),
  end: new Date("2026-06-07T22:00:00.000Z"),
  days: 2,
};

let unmount = () => {};
afterEach(() => unmount());

const publicEnv = publicEnvSchema.parse({
  NEXT_PUBLIC_APP_URL: "https://app.louez.test",
  NEXT_PUBLIC_APP_DOMAIN: "louez.test",
});

const renderRow = (control: Omit<PickupDayUnbilledSummaryControl, "onCheckedChange">) => {
  const changes: boolean[] = [];
  const view = mount(
    <PublicEnvProvider config={publicEnv}>
      <NextIntlClientProvider locale="en" timeZone="Europe/Paris" messages={messages}>
        <NewReservationSummaryPickupDayUnbilledRow
          {...control}
          onCheckedChange={(checked) => changes.push(checked)}
        />
      </NextIntlClientProvider>
    </PublicEnvProvider>,
  );
  unmount = view.unmount;
  const text = () => view.container.textContent ?? "";
  const removeButton = () =>
    view.container.querySelector<HTMLButtonElement>(
      `button[aria-label="${words.pickupDayUnbilledRemove}"]`,
    );
  return { ...view, changes, text, removeButton };
};

test("off, it is a link alone that turns the pickup day off", () => {
  const { container, changes, text, removeButton } = renderRow({
    checked: false,
    billedWindow,
    timezone: "Europe/Paris",
  });

  assert.ok(text().includes(words.pickupDayUnbilled));
  assert.ok(!text().includes(words.pickupDayUnbilledActive));
  assert.ok(!text().includes("Billed"), "no days billed while off");
  assert.equal(removeButton(), null);

  const link = container.querySelector<HTMLButtonElement>("button");
  assert.ok(link, "the link");
  act(() => link.click());
  assert.deepEqual(changes, [true]);
});

test("on, it says the days billed and its × bills the pickup day again", () => {
  const { changes, text, removeButton } = renderRow({
    checked: true,
    billedWindow,
    timezone: "Europe/Paris",
  });

  assert.ok(text().includes(words.pickupDayUnbilledActive));
  assert.ok(!text().includes(words.pickupDayUnbilled), "the link is gone");
  assert.ok(text().includes("Billed Sat, Jun 6 to Sun, Jun 7 · 2 days"), text());

  const remove = removeButton();
  assert.ok(remove, "the × to bill the pickup day");
  act(() => remove.click());
  assert.deepEqual(changes, [false]);
});

test("the store rule's hint is said under the days billed, and under the link", () => {
  const on = renderRow({ checked: true, billedWindow, timezone: "Europe/Paris", hint: HINT });
  assert.ok(on.text().endsWith(HINT), "under the days billed");
  on.unmount();

  const off = renderRow({ checked: false, billedWindow, timezone: "Europe/Paris", hint: HINT });
  assert.ok(off.text().startsWith(words.pickupDayUnbilled));
  assert.ok(off.text().endsWith(HINT), "under the link");
});

// Held by the page as the forms hold it: the row is told the new value back.
const renderToggle = (initial: boolean) => {
  let setFromElsewhere: (checked: boolean) => void = () => {};
  const Harness = () => {
    const [checked, setChecked] = useState(initial);
    setFromElsewhere = setChecked;
    return (
      <NewReservationSummaryPickupDayUnbilledRow
        checked={checked}
        onCheckedChange={setChecked}
        billedWindow={billedWindow}
        timezone="Europe/Paris"
      />
    );
  };
  const view = mount(
    <PublicEnvProvider config={publicEnv}>
      <NextIntlClientProvider locale="en" timeZone="Europe/Paris" messages={messages}>
        <Harness />
      </NextIntlClientProvider>
    </PublicEnvProvider>,
  );
  unmount = view.unmount;
  const link = () =>
    [...view.container.querySelectorAll("button")].find((button) =>
      button.textContent?.includes(words.pickupDayUnbilled),
    );
  const remove = () =>
    view.container.querySelector<HTMLButtonElement>(
      `button[aria-label="${words.pickupDayUnbilledRemove}"]`,
    );
  return {
    ...view,
    link,
    remove,
    setFromElsewhere: (checked: boolean) => setFromElsewhere(checked),
  };
};

test("a toggle moves the focus to the button that replaces it, and nothing else does", () => {
  const offAtMount = renderToggle(false);
  assert.ok(document.activeElement === document.body, "no focus taken at mount, off");
  offAtMount.unmount();

  const view = renderToggle(true);
  assert.ok(document.activeElement === document.body, "no focus taken at mount, on");

  const remove = view.remove();
  assert.ok(remove, "the ×");
  act(() => {
    remove.focus();
    remove.click();
  });
  const link = view.link();
  assert.ok(link, "the link, once off");
  assert.ok(document.activeElement === link, "on → off: the focus is on the link");

  act(() => link.click());
  assert.ok(view.remove(), "the ×, once on");
  assert.ok(document.activeElement === view.remove(), "off → on: the focus is on the ×");

  // A value set elsewhere (new dates, the store's rule) leaves the focus where it is.
  act(() => view.remove()?.blur());
  act(() => view.setFromElsewhere(false));
  assert.ok(view.link());
  assert.ok(document.activeElement === document.body, "no focus taken by a value set elsewhere");
});
