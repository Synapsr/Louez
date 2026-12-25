import "@/lib/testing/install-dom";
// Before the editor, which builds the oRPC client with the `fetch` it finds.
import { controlledRpc, type RpcCall } from "@/lib/testing/fake-fetch";

import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { act, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Window as HappyWindow } from "happy-dom";
import { NextIntlClientProvider } from "next-intl";

import { Dialog, DialogPopup, DialogTitle } from "@louez/ui";

import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { StoreProvider } from "@/contexts/store-context";
import { mount, settle, tick } from "@/lib/testing/dom";
import type { RentalPeriodRules } from "@/lib/utils/util.rental-period";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import messages from "@/messages/en.json";

import type { RentalPeriodValue } from "./core/types";
import { PeriodEditor } from "./period-editor";
import { RentalPeriodPicker } from "./rental-period-picker";

// The dates step on a phone, as a quick add shows it: the calendar asks the
// store which days the product can be booked from or to, and the period
// chosen is checked before "Confirm". On a slow network those checks run
// while the visitor taps: a tap is never lost to them, a late answer never
// speaks for a newer period, and the field the next tap fills stands out.

const PRODUCT = "prd_tent_000000000001";
const RULES: RentalPeriodRules = {
  pricingMode: "day",
  minRentalMinutes: 24 * 60,
  advanceNoticeMinutes: 0,
  timezone: "Europe/Paris",
};
const { dateSelection } = messages.storefront;

/** The test's browser (`install-dom`), whose viewport each test sets. */
const browser = window as unknown as HappyWindow;
const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1440, height: 900 };

let unmount = () => {};
let queryClient: QueryClient | null = null;
afterEach(() => {
  unmount();
  unmount = () => {};
  // A check left unanswered goes with its client.
  queryClient?.clear();
  queryClient = null;
  document.body.innerHTML = "";
  mock.timers.reset();
});

/** Monday 3 June 2030, 09:45 in Paris, on a phone unless said otherwise. */
const setUp = ({
  now = "2030-06-03T07:45:00.000Z",
  viewport = PHONE,
}: { now?: string; viewport?: typeof PHONE } = {}) => {
  mock.timers.reset();
  mock.timers.enable({ apis: ["setTimeout", "Date"], now: new Date(now) });
  browser.happyDOM.setViewport(viewport);
};
beforeEach(() => setUp());

const render = (node: ReactNode) => {
  const calls = controlledRpc();
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = mount(
    <PublicEnvProvider
      config={publicEnvSchema.parse({
        NEXT_PUBLIC_APP_URL: "https://app.louez.test",
        NEXT_PUBLIC_APP_DOMAIN: "louez.test",
      })}
    >
      <QueryClientProvider client={queryClient}>
        <NextIntlClientProvider locale="en" timeZone="Europe/Paris" messages={messages}>
          <StoreProvider storeId="store" currency="EUR" storeSlug="shop" storeName="Shop">
            {node}
          </StoreProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>
    </PublicEnvProvider>,
  );
  unmount = view.unmount;
  return calls;
};

/** The quick add's dates step: the editor in a sheet, checking one product. */
const renderQuickAdd = () => {
  const onApply = mock.fn<(period: RentalPeriodValue) => void>();
  const calls = render(
    <Dialog open>
      <DialogPopup>
        <DialogTitle>Tent</DialogTitle>
        <PeriodEditor
          productId={PRODUCT}
          value={null}
          rules={RULES}
          variant="sheet"
          onApply={onApply}
        />
      </DialogPopup>
    </Dialog>,
  );
  return { calls, onApply };
};

/** An answer reaches the editor on the next turn of the clock. */
const answered = async () => {
  await settle();
  await tick(10);
  await settle();
};

const callsTo = (calls: RpcCall[], endpoint: "calendar" | "get") =>
  calls.filter((call) => call.endpoint === endpoint);

/** The calendar's answer: every day it asked about can be booked. */
const allAvailable = Array.from({ length: 62 }, () => ({ available: true }));
const periodAnswer = (availableQuantity: number) => ({
  products: [{ productId: PRODUCT, availableQuantity }],
  businessHoursValidation: { valid: true, errors: [] },
  advanceNoticeValidation: { valid: true },
});

const dayCell = (isoDay: string) => {
  const cell = document.querySelector<HTMLElement>(`td[data-day="${isoDay}"]:not([data-outside])`);
  assert.ok(cell, `the calendar shows ${isoDay}`);
  return cell;
};

const dayButton = (isoDay: string) => {
  const button = dayCell(isoDay).querySelector("button");
  assert.ok(button, `${isoDay} can be tapped`);
  return button;
};

const tapDay = (isoDay: string) => {
  const button = dayButton(isoDay);
  assert.equal(button.disabled, false, `${isoDay} is not disabled`);
  act(() => button.click());
};

const dayOf = (selector: string) =>
  document.querySelector(`td ${selector}`)?.closest("td")?.getAttribute("data-day") ?? null;

const shownRange = () => ({
  start: dayOf('[data-range-start="true"]'),
  end: dayOf('[data-range-end="true"]'),
});

const confirmButton = () => {
  const button = document.querySelector<HTMLButtonElement>('[data-demo-target="period-apply"]');
  assert.ok(button, "the editor offers Confirm");
  return button;
};

/** The labels of the fields the next tap fills: one at most. */
const expectedFields = () =>
  [...document.querySelectorAll("[data-expected] label")].map((label) => label.textContent);

/** What the editor says of its checks (the calendar's caption speaks for itself). */
const statusText = () =>
  [...document.querySelectorAll('[role="status"]')]
    .filter((status) => !status.closest('[data-slot="calendar"]'))
    .map((status) => status.textContent)
    .join(" ");

/** Opens the editor and lets the first calendar check answer. */
const openChecked = async () => {
  const editor = renderQuickAdd();
  await answered();
  callsTo(editor.calls, "calendar")[0]?.answer.resolve(allAvailable);
  await answered();
  return editor;
};

test("a day tapped while the calendar is still being checked is kept at once, nothing covers it", async () => {
  const { calls } = renderQuickAdd();
  await answered();
  assert.equal(callsTo(calls, "calendar").length, 1, "the calendar is being checked");
  assert.match(statusText(), new RegExp(dateSelection.availabilityChecking));

  const calendar = document.querySelector('[data-slot="calendar"]');
  assert.ok(calendar?.parentElement);
  assert.equal(calendar.parentElement.children.length, 1, "no veil lies over the calendar");

  tapDay("2030-06-10");
  await settle();
  assert.equal(shownRange().start, "2030-06-10");
});

test("an end date tapped while the calendar checks the new start is kept, and an unavailable period keeps Confirm off", async () => {
  const { calls, onApply } = await openChecked();

  tapDay("2030-06-10");
  await answered();
  assert.equal(callsTo(calls, "calendar").length, 2, "the days after the start are checked");

  // That answer is still on its way: the visitor taps the end date.
  tapDay("2030-06-14");
  await answered();
  assert.deepEqual(shownRange(), { start: "2030-06-10", end: "2030-06-14" });

  const check = callsTo(calls, "get").at(-1);
  assert.ok(check, "the period chosen is checked");
  assert.match(await check.sent, /2030-06-10T07:00:00\.000Z.*2030-06-14T16:00:00\.000Z/);
  check.answer.resolve(periodAnswer(0));
  await answered();

  assert.match(statusText(), new RegExp(dateSelection.availabilityUnavailable));
  assert.equal(confirmButton().disabled, true);
  act(() => confirmButton().click());
  assert.equal(onApply.mock.callCount(), 0);
});

test("start, end, Confirm: three taps on a slow network, and the period is the one chosen", async () => {
  const { calls, onApply } = renderQuickAdd();
  await answered();

  // No answer has come yet when each tap lands.
  tapDay("2030-06-10");
  await answered();
  tapDay("2030-06-14");
  await answered();
  assert.equal(confirmButton().disabled, false, "Confirm takes the tap while the check runs");
  act(() => confirmButton().click());
  await settle();
  assert.equal(confirmButton().getAttribute("aria-busy"), "true", "Confirm says it is waiting");
  assert.equal(onApply.mock.callCount(), 0, "nothing is committed before the store answers");

  callsTo(calls, "get").at(-1)?.answer.resolve(periodAnswer(2));
  await answered();

  assert.equal(onApply.mock.callCount(), 1);
  const [period] = onApply.mock.calls[0]?.arguments ?? [];
  assert.equal(period?.start.toISOString(), "2030-06-10T07:00:00.000Z");
  assert.equal(period?.end.toISOString(), "2030-06-14T16:00:00.000Z");
});

test("a late answer for an earlier period never confirms the newer one", async () => {
  const { calls, onApply } = await openChecked();
  tapDay("2030-06-10");
  await answered();
  tapDay("2030-06-14");
  await answered();
  act(() => confirmButton().click());
  await settle();
  const first = callsTo(calls, "get").at(-1);

  // The visitor changes their mind before the store answers.
  tapDay("2030-06-08");
  await answered();
  tapDay("2030-06-12");
  await answered();
  assert.deepEqual(shownRange(), { start: "2030-06-08", end: "2030-06-12" });

  first?.answer.resolve(periodAnswer(2));
  await answered();
  assert.equal(onApply.mock.callCount(), 0, "the answer for 10–14 June confirms nothing");

  const second = callsTo(calls, "get").at(-1);
  assert.notEqual(second, first);
  second?.answer.resolve(periodAnswer(0));
  await answered();
  assert.match(statusText(), new RegExp(dateSelection.availabilityUnavailable));
  assert.equal(confirmButton().disabled, true);
  assert.equal(onApply.mock.callCount(), 0);
});

test("the calendar asks once: a render alone, as the clock passes a time slot, never asks again", async () => {
  // 10:00 in Paris: today's first slot is gone a moment later.
  setUp({ now: "2030-06-03T08:00:00.000Z" });
  const { calls } = renderQuickAdd();
  await answered();
  await tick(60_000);
  callsTo(calls, "calendar")[0]?.answer.resolve(allAvailable);
  await answered();
  await tick(60_000);
  await answered();

  assert.equal(callsTo(calls, "calendar").length, 1);
  assert.equal(statusText(), "", "nothing is being checked any more");
});

test("the field the next tap fills stands out: pickup, then return, then none", async () => {
  await openChecked();
  assert.deepEqual(expectedFields(), [dateSelection.startLabel]);

  tapDay("2030-06-10");
  await answered();
  assert.deepEqual(expectedFields(), [dateSelection.endLabel], "the calendar waits for the return");

  tapDay("2030-06-14");
  await answered();
  assert.deepEqual(expectedFields(), []);
});

/** The product page's period on a phone: two fields that open the sheet. */
const renderProductPeriod = (value: RentalPeriodValue | null = null) => {
  const onChange = mock.fn<(period: RentalPeriodValue) => void>();
  render(<RentalPeriodPicker layout="inline" value={value} rules={RULES} onChange={onChange} />);
  return { onChange };
};

const tapPeriodField = (field: "start" | "end") => {
  const trigger = document.querySelector<HTMLElement>(`[data-period-field="${field}"]`);
  assert.ok(trigger, `the ${field} field is shown`);
  act(() => trigger.click());
};

test("Return tapped without dates: the pickup comes first, then the calendar waits for the return", async () => {
  const { onChange } = renderProductPeriod();
  await settle();
  tapPeriodField("end");
  await answered();

  assert.deepEqual(expectedFields(), [dateSelection.startLabel], "a return needs its pickup");
  assert.equal(dayButton("2030-06-04").disabled, false, "no day is closed to the visitor");
  const returnTime = document.querySelector<HTMLButtonElement>(
    '[data-slot="select-trigger"][id$="-end"]',
  );
  assert.ok(returnTime, "the sheet shows the return time");
  assert.equal(returnTime.disabled, false, "the return answers a tap before its day");
  assert.equal(returnTime.hasAttribute("data-disabled"), false);

  tapDay("2030-06-10");
  await settle();
  assert.deepEqual(expectedFields(), [dateSelection.endLabel]);

  tapDay("2030-06-14");
  await settle();
  assert.deepEqual(shownRange(), { start: "2030-06-10", end: "2030-06-14" });
  act(() => confirmButton().click());
  await settle();
  assert.equal(onChange.mock.callCount(), 1);
});

test("Return tapped with a period: the calendar waits for the return and keeps the pickup", async () => {
  renderProductPeriod({
    start: new Date("2030-06-10T07:00:00.000Z"),
    end: new Date("2030-06-14T16:00:00.000Z"),
  });
  await settle();
  tapPeriodField("end");
  await answered();

  assert.deepEqual(expectedFields(), [dateSelection.endLabel]);
  tapDay("2030-06-20");
  await settle();
  assert.deepEqual(shownRange(), { start: "2030-06-10", end: "2030-06-20" });
});

/** A day's whole cell is its button: nothing else in it, nothing over it. */
const assertWholeCellTappable = () => {
  const cells = [...document.querySelectorAll<HTMLElement>('td[role="gridcell"]')];
  assert.ok(cells.length >= 28);
  for (const cell of cells) {
    if (cell.hasAttribute("data-hidden")) continue;
    assert.equal(cell.children.length, 1, `${cell.dataset.day} holds its button alone`);
    const button = cell.firstElementChild;
    assert.equal(button?.tagName, "BUTTON");
    const classes = button?.className.split(/\s+/) ?? [];
    assert.ok(classes.includes("w-full") && classes.includes("aspect-square"));
  }
};

test("in the phone's sheet, a day's whole 44 px cell takes the tap, and Confirm stays out of the scroll", async () => {
  renderQuickAdd();
  await answered();

  const calendar = document.querySelector<HTMLElement>('[data-slot="calendar"]');
  assert.equal(calendar?.dataset.density, "comfortable", "44 px cells");
  assert.equal(calendar?.dataset.fill, undefined, "cells are not shrunk to a centred disc");
  assert.match(calendar?.className ?? "", /--cell-size:min\(--spacing\(11\),100cqi\/7\)/);
  assertWholeCellTappable();

  const confirm = confirmButton();
  assert.ok(confirm.closest('[data-slot="dialog-footer"]'), "Confirm sits in the sheet's footer");
  assert.equal(confirm.closest('[data-slot="dialog-panel"]'), null, "the panel scrolls without it");
});

test("on a desktop, the popover keeps its calendar: touch-sized cells, whole cell tappable", async () => {
  setUp({ viewport: DESKTOP });
  renderProductPeriod();
  await settle();
  tapPeriodField("start");
  await answered();

  const calendar = document.querySelector<HTMLElement>('[data-slot="calendar"]');
  assert.equal(calendar?.dataset.density, "default");
  assert.equal(calendar?.dataset.touchTarget, "true");
  assert.equal(document.querySelectorAll(".rdp-month").length, 2, "two months side by side");
  assertWholeCellTappable();
  assert.equal(statusText(), "", "nothing is checked without a product");
});
