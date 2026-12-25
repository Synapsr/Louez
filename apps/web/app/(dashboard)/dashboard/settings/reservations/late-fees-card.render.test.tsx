import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { act, useState } from "react";
import { NextIntlClientProvider } from "next-intl";

import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { StoreProvider } from "@/contexts/store-context";
import { mount, settle } from "@/lib/testing/dom";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import messages from "@/messages/en.json";

import { LateFeesCard } from "./late-fees-card";
import type { LateFeeSettingsValue } from "./util.late-fee-settings";

// The store's late fees in its settings: three choices, the fields each one
// needs, and how it is counted in the "?", with an example of its own figures.

const words = messages.dashboard.settings.lateFees;
const OFF: LateFeeSettingsValue = { method: "off", amount: null, graceMinutes: 60, cap: null };

let unmount: (() => void) | null = null;
afterEach(() => {
  unmount?.();
  unmount = null;
});

const show = async (initial: LateFeeSettingsValue, amountInvalid = false) => {
  const changes: LateFeeSettingsValue[] = [];
  const Form = () => {
    const [value, setValue] = useState(initial);
    return (
      <LateFeesCard
        value={value}
        onChange={(next) => {
          changes.push(next);
          setValue(next);
        }}
        amountInvalid={amountInvalid}
      />
    );
  };
  const mounted = mount(
    <PublicEnvProvider
      config={publicEnvSchema.parse({
        NEXT_PUBLIC_APP_URL: "https://app.louez.test",
        NEXT_PUBLIC_APP_DOMAIN: "louez.test",
      })}
    >
      <NextIntlClientProvider locale="en" timeZone="Europe/Paris" messages={messages}>
        <StoreProvider storeId="store_late" currency="EUR" storeSlug="late" storeName="Late">
          <Form />
        </StoreProvider>
      </NextIntlClientProvider>
    </PublicEnvProvider>,
  );
  unmount = mounted.unmount;
  await settle();
  return changes;
};

const field = (id: string) => document.getElementById(id);
const choose = async (label: string) => {
  const segment = [...document.querySelectorAll<HTMLElement>("label")].find(
    (element) => element.textContent === label,
  );
  assert.ok(segment, `no "${label}"`);
  const radio = segment.querySelector<HTMLElement>('[role="radio"]');
  await act(async () => (radio ?? segment).click());
  await settle();
};

test("off, the three choices and nothing else to fill in", async () => {
  await show(OFF);
  for (const label of Object.values(words.methods)) {
    assert.ok(document.body.textContent?.includes(label), label);
  }
  assert.equal(field("late-fee-daily-amount"), null);
  assert.equal(field("late-fee-grace"), null);
  assert.equal(field("late-fee-cap"), null);
});

test("the rental's price needs no amount; an amount per day does, and keeps the rest", async () => {
  const changes = await show(OFF);
  await choose(words.methods.rental_rate);
  assert.equal(field("late-fee-daily-amount"), null);
  assert.match(field("late-fee-grace")?.textContent ?? "", /1 hour/);
  assert.equal(field("late-fee-cap")?.getAttribute("placeholder"), words.noCap);
  await choose(words.methods.fixed_per_day);
  assert.ok(field("late-fee-daily-amount"));
  assert.deepEqual(changes, [
    { ...OFF, method: "rental_rate" },
    { ...OFF, method: "fixed_per_day" },
  ]);
});

test('the "?" explains the choice with an example of its own figures', async () => {
  await show({ method: "fixed_per_day", amount: 15, graceMinutes: 60, cap: 20 });
  const help = document.querySelector<HTMLButtonElement>(
    `button[aria-label="${messages.common.lateFee.helpLabel}"]`,
  );
  assert.ok(help);
  // Nothing of it stays on the card.
  assert.ok(!document.body.textContent?.includes(words.helpDecide));
  await act(async () => help.click());
  await settle();
  assert.match(document.body.textContent ?? "", /at €15\.00 a day: 2 days started, so €20\.00/);
  assert.ok(document.body.textContent?.includes(words.helpDecide));
});

test("a daily amount left empty says so under its field", async () => {
  await show({ ...OFF, method: "fixed_per_day" }, true);
  assert.ok(document.body.textContent?.includes(words.amountRequired));
  assert.equal(field("late-fee-daily-amount")?.getAttribute("aria-invalid"), "true");
});
