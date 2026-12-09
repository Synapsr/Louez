import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { act, useState } from "react";
import { NextIntlClientProvider } from "next-intl";

import { mount, typeInto } from "@/lib/testing/dom";
import messages from "@/messages/en.json";

import {
  DEFAULT_DEPOSIT_RETURN_DEADLINE_DAYS,
  DepositReturnDeadlineCard,
} from "./deposit-return-deadline-card";

// The store's deposit return deadline in the reservation rules: off by
// default, turned on with a starting deadline, changed by typing, and off
// again as null, which deletes nothing.

const words = messages.dashboard.settings.depositReturn;

let unmount: (() => void) | null = null;
afterEach(() => {
  unmount?.();
  unmount = null;
});

/** The card as the form holds it, with every value it hands back. */
const render = (initial: number | null) => {
  const changes: Array<number | null> = [];
  const Harness = () => {
    const [value, setValue] = useState(initial);
    return (
      <DepositReturnDeadlineCard
        value={value}
        onChange={(next) => {
          changes.push(next);
          setValue(next);
        }}
      />
    );
  };
  const mounted = mount(
    <NextIntlClientProvider locale="en" timeZone="Europe/Paris" messages={messages}>
      <Harness />
    </NextIntlClientProvider>,
  );
  unmount = mounted.unmount;
  return { container: mounted.container, changes };
};

const toggle = (container: HTMLElement) => {
  const control = container.querySelector<HTMLElement>(`[aria-label="${words.enableLabel}"]`);
  assert.ok(control, "the switch, by its name");
  return control;
};
const daysInput = (container: HTMLElement) =>
  container.querySelector<HTMLInputElement>("#deposit-return-deadline-days");
const click = (element: HTMLElement) =>
  act(() => {
    element.dispatchEvent(new window.MouseEvent("click", { bubbles: true }) as unknown as Event);
  });

test("off by default: no days to type, and the note says turning it off deletes nothing", () => {
  const { container } = render(null);
  assert.equal(toggle(container).getAttribute("aria-checked"), "false");
  assert.equal(daysInput(container), null);
  assert.match(container.textContent ?? "", new RegExp(words.title));
  assert.match(container.textContent ?? "", /no payment or history is deleted/);
});

test("turned on, it starts from a deadline; typed days change it; turned off, it is null again", () => {
  const { container, changes } = render(null);
  click(toggle(container));
  assert.deepEqual(changes, [DEFAULT_DEPOSIT_RETURN_DEADLINE_DAYS]);
  const input = daysInput(container);
  assert.ok(input);
  assert.equal(input.value, String(DEFAULT_DEPOSIT_RETURN_DEADLINE_DAYS));
  assert.match(container.textContent ?? "", /Calendar days after the rental is marked returned/);

  typeInto(input, "30");
  // An empty field or zero is no deadline yet: nothing is handed back for it.
  typeInto(input, "");
  typeInto(input, "0");
  // Past the longest deadline, the longest.
  typeInto(input, "900");
  assert.deepEqual(changes, [DEFAULT_DEPOSIT_RETURN_DEADLINE_DAYS, 30, 365]);

  click(toggle(container));
  assert.equal(changes.at(-1), null);
  assert.equal(daysInput(container), null);

  // On again, it comes back with the last deadline typed.
  click(toggle(container));
  assert.equal(changes.at(-1), 365);
});
