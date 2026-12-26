import "@/lib/testing/install-dom";
// Before the editor, which builds the oRPC client with the `fetch` it finds.
import { controlledRpc, type RpcCall } from "@/lib/testing/fake-fetch";

import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { act, type ReactNode } from "react";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Window as HappyWindow } from "happy-dom";
import { NextIntlClientProvider } from "next-intl";

import { Dialog, DialogPopup, DialogTitle } from "@louez/ui";

import { BookingPeriodField } from "@/app/(storefront)/[slug]/product/[productId]/booking-period-field";
import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { StoreProvider } from "@/contexts/store-context";
import {
  layOutCalendar,
  pointFrom,
  ROW_HEIGHT,
  tapAt,
  WEEK_GAP,
} from "@/lib/testing/calendar-layout";
import { mount, settle, tick } from "@/lib/testing/dom";
import type { RentalPeriodRules } from "@/lib/utils/util.rental-period";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import messages from "@/messages/en.json";

import type { RentalPeriodValue } from "./core/types";
import { PeriodEditor } from "./period-editor";
import { PeriodInteractionContext } from "./period-interaction-context";
import { PeriodSheet } from "./period-sheet";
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
  mock.restoreAll();
  onlineManager.setOnline(true);
  Reflect.deleteProperty(browser, "visualViewport");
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

/** The same, as assistive technologies hear it: the current step. */
const currentSteps = () =>
  [...document.querySelectorAll('[aria-current="step"]')].map(
    (field) => document.querySelector(`label[for="${field.id}"]`)?.textContent,
  );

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
  assert.deepEqual(currentSteps(), [dateSelection.startLabel], "and is the current step");

  tapDay("2030-06-10");
  await answered();
  assert.deepEqual(expectedFields(), [dateSelection.endLabel], "the calendar waits for the return");
  assert.deepEqual(currentSteps(), [dateSelection.endLabel]);

  tapDay("2030-06-14");
  await answered();
  assert.deepEqual(expectedFields(), []);
  assert.deepEqual(currentSteps(), []);
});

/** The product page's period on a phone: two fields that open the sheet. */
const renderProductPeriod = (value: RentalPeriodValue | null = null) => {
  const onChange = mock.fn<(period: RentalPeriodValue) => void>();
  const calls = render(
    <RentalPeriodPicker layout="inline" value={value} rules={RULES} onChange={onChange} />,
  );
  return { calls, onChange };
};

const tapPeriodField = (field: "start" | "end") => {
  const trigger = document.querySelector<HTMLElement>(`[data-period-field="${field}"]`);
  assert.ok(trigger, `the ${field} field is shown`);
  act(() => trigger.click());
};

test("Return tapped without dates: the pickup comes first, then the calendar waits for the return", async () => {
  const { calls, onChange } = renderProductPeriod();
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
  assert.equal(calls.length, 0, "a picker for no product asks the store nothing");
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

/**
 * A day's whole cell is its button: nothing else in it, nothing over it, and
 * a square hit area under its rounded mark, border and half the space between
 * two weeks included, so a tap in a corner or just off the cell still picks
 * the day.
 */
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
    assert.ok(
      classes.includes("before:absolute") &&
        classes.includes("before:-inset-x-(--border-s)") &&
        classes.includes("before:-inset-y-[calc(var(--week-gap)/2+var(--border-s))]"),
      `${cell.dataset.day} takes a tap in its corners and up to the next week`,
    );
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

test("in the phone's sheet, a tap between two weeks fills the period, and never from a past day", async () => {
  layOutCalendar();
  renderQuickAdd();
  await answered();
  /** Between two weeks, on the side of the day. */
  const tapOff = (isoDay: string, side: 1 | -1) => {
    const cell = dayCell(isoDay);
    const week = cell.closest("tr");
    assert.ok(week);
    tapAt(week, pointFrom(cell, { x: 0, y: side * (ROW_HEIGHT / 2 + WEEK_GAP / 4) }));
  };

  // Sunday 2 June is past, Sunday 9 is right below it.
  tapOff("2030-06-02", 1);
  await settle();
  assert.deepEqual(shownRange(), { start: null, end: null });

  tapOff("2030-06-09", -1);
  await settle();
  assert.equal(shownRange().start, "2030-06-09");
  tapOff("2030-06-14", 1);
  await settle();
  assert.deepEqual(shownRange(), { start: "2030-06-09", end: "2030-06-14" });
});

test("on a desktop, the popover keeps its calendar: touch-sized cells, whole cell tappable", async () => {
  setUp({ viewport: DESKTOP });
  const { calls } = renderProductPeriod();
  await settle();
  tapPeriodField("start");
  await answered();

  const calendar = document.querySelector<HTMLElement>('[data-slot="calendar"]');
  assert.equal(calendar?.dataset.density, "default");
  assert.equal(calendar?.dataset.touchTarget, "true");
  assert.equal(document.querySelectorAll(".rdp-month").length, 2, "two months side by side");
  assertWholeCellTappable();
  assert.equal(statusText(), "", "nothing is checked without a product");
  assert.equal(calls.length, 0);
});

// The product page's own sheet checks its product too.

const renderBooking = () => {
  const onChange = mock.fn<(period: RentalPeriodValue) => void>();
  const onOpenChange = mock.fn<(open: boolean) => void>();
  const calls = render(
    <BookingPeriodField
      productId={PRODUCT}
      value={null}
      onChange={onChange}
      open
      onOpenChange={onOpenChange}
      rules={RULES}
    />,
  );
  return { calls, onChange, onOpenChange };
};

test("on the product page, an end date tapped during the check is kept; an unavailable period keeps Confirm off and the sheet open", async () => {
  const { calls, onChange, onOpenChange } = renderBooking();
  await answered();
  assert.equal(callsTo(calls, "calendar").length, 1, "the product's days are checked");

  tapDay("2030-06-10");
  await answered();
  tapDay("2030-06-14");
  await answered();
  assert.deepEqual(shownRange(), { start: "2030-06-10", end: "2030-06-14" });

  const check = callsTo(calls, "get").at(-1);
  assert.ok(check, "the product's stock is checked for the period");
  check.answer.resolve(periodAnswer(0));
  await answered();

  assert.match(statusText(), new RegExp(dateSelection.availabilityUnavailable));
  assert.equal(confirmButton().disabled, true);
  act(() => confirmButton().click());
  await settle();
  assert.equal(onChange.mock.callCount(), 0);
  assert.equal(onOpenChange.mock.callCount(), 0, "the sheet stays open");
});

test("on the product page, start, end, Confirm: three taps while the stock is checked, each period asked once", async () => {
  const { calls, onChange, onOpenChange } = renderBooking();
  await answered();
  tapDay("2030-06-10");
  await answered();
  tapDay("2030-06-14");
  await answered();
  act(() => confirmButton().click());
  await settle();
  assert.equal(onChange.mock.callCount(), 0, "nothing is committed before the store answers");
  // The pickup's default return (10–11 June), then the one tapped (10–14 June).
  const asked = await Promise.all(callsTo(calls, "get").map((call) => call.sent));
  assert.equal(asked.length, 2);
  assert.match(asked[0] ?? "", /2030-06-11T16:00:00\.000Z/);
  assert.match(asked[1] ?? "", /2030-06-14T16:00:00\.000Z/);

  callsTo(calls, "get")[1]?.answer.resolve(periodAnswer(2));
  await answered();
  assert.equal(onChange.mock.callCount(), 1);
  const [period] = onChange.mock.calls[0]?.arguments ?? [];
  assert.equal(period?.start.toISOString(), "2030-06-10T07:00:00.000Z");
  assert.equal(period?.end.toISOString(), "2030-06-14T16:00:00.000Z");
  assert.deepEqual(
    onOpenChange.mock.calls.map((call) => call.arguments[0]),
    [false],
    "the sheet closes once the period is confirmed",
  );
});

// A time field the visitor reaches for hands the calendar to its day.

const keyDown = (element: Element, key: string) =>
  act(() => {
    element.dispatchEvent(
      new browser.KeyboardEvent("keydown", {
        key,
        bubbles: true,
        cancelable: true,
      }) as unknown as Event,
    );
  });

const timeTrigger = (field: "start" | "end") => {
  const trigger = document.querySelector<HTMLElement>(
    `[data-slot="select-trigger"][id$="-${field}"]`,
  );
  assert.ok(trigger, `the sheet shows the ${field} time`);
  return trigger;
};

/** A tap on a time field opens its list (happy-dom opens it from the keyboard). */
const openTimes = async (field: "start" | "end") => {
  const trigger = timeTrigger(field);
  act(() => {
    trigger.dispatchEvent(
      new browser.PointerEvent("pointerdown", {
        bubbles: true,
        cancelable: true,
        pointerType: "touch",
      }) as unknown as Event,
    );
    trigger.focus();
  });
  keyDown(trigger, "ArrowDown");
  await tick(50);
  assert.equal(trigger.getAttribute("aria-expanded"), "true", `the ${field} times are listed`);
};

const closeTimes = async () => {
  assert.ok(document.activeElement);
  keyDown(document.activeElement, "Escape");
  await tick(50);
  assert.equal(document.querySelector('[data-slot="select-trigger"][aria-expanded="true"]'), null);
};

const chooseTime = async (time: string) => {
  const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
    (candidate) => candidate.textContent?.trim() === time,
  );
  assert.ok(option, `${time} is offered`);
  act(() => option.click());
  await tick(50);
};

test("Return reached in the sheet, its times closed unchosen: the calendar waits for the return", async () => {
  await openChecked();
  tapDay("2030-06-10");
  await answered();
  assert.equal(dayButton("2030-06-08").disabled, false, "a day before the pickup would move it");

  await openTimes("end");
  await closeTimes();

  assert.deepEqual(expectedFields(), [dateSelection.endLabel]);
  assert.equal(dayButton("2030-06-08").disabled, true, "the return comes after the pickup");
  tapDay("2030-06-13");
  await settle();
  assert.deepEqual(shownRange(), { start: "2030-06-10", end: "2030-06-13" });
});

test("Pickup reached in the sheet: its time chosen, the calendar moves on to the return", async () => {
  const { onChange } = renderProductPeriod();
  await settle();
  tapPeriodField("start");
  await answered();
  tapDay("2030-06-10");
  await settle();
  assert.deepEqual(expectedFields(), [dateSelection.endLabel]);

  await openTimes("start");
  assert.deepEqual(expectedFields(), [dateSelection.startLabel], "the pickup is being edited");
  assert.equal(dayButton("2030-06-08").disabled, false, "its day can still move");
  await chooseTime("10:00");
  assert.deepEqual(expectedFields(), [dateSelection.endLabel], "the pickup is complete");

  tapDay("2030-06-14");
  await settle();
  assert.deepEqual(shownRange(), { start: "2030-06-10", end: "2030-06-14" });
  act(() => confirmButton().click());
  await settle();
  const [period] = onChange.mock.calls[0]?.arguments ?? [];
  assert.equal(period?.start.toISOString(), "2030-06-10T08:00:00.000Z", "10:00 in Paris");
});

// Only the store's fresh word confirms a period.

const chooseCheckedPeriod = async (answer: number) => {
  const editor = await openChecked();
  tapDay("2030-06-10");
  await answered();
  tapDay("2030-06-14");
  await answered();
  callsTo(editor.calls, "get").at(-1)?.answer.resolve(periodAnswer(answer));
  await answered();
  return editor;
};

test("offline, an answer past its time never confirms: Confirm waits for the network", async () => {
  const { calls, onApply } = await chooseCheckedPeriod(2);
  assert.equal(confirmButton().disabled, false);

  onlineManager.setOnline(false);
  await tick(31_000);
  // The visitor goes through the same period again: it is asked again,
  // and the question waits for the network.
  tapDay("2030-06-10");
  await answered();
  tapDay("2030-06-14");
  await answered();
  const asked = callsTo(calls, "get").length;
  act(() => confirmButton().click());
  await answered();
  assert.equal(onApply.mock.callCount(), 0, "the old answer is not the store's word now");
  assert.match(statusText(), new RegExp(dateSelection.availabilityChecking));

  act(() => onlineManager.setOnline(true));
  await answered();
  assert.equal(callsTo(calls, "get").length, asked + 1, "asked once the network is back");
  callsTo(calls, "get").at(-1)?.answer.resolve(periodAnswer(0));
  await answered();
  assert.equal(onApply.mock.callCount(), 0);
  assert.match(statusText(), new RegExp(dateSelection.availabilityUnavailable));
});

test("an answer past its time is asked again before Confirm commits", async () => {
  const { calls, onApply } = await chooseCheckedPeriod(2);
  const first = callsTo(calls, "get").at(-1);
  await tick(31_000);

  act(() => confirmButton().click());
  await answered();
  assert.equal(onApply.mock.callCount(), 0, "nothing is committed on the old answer");
  const recheck = callsTo(calls, "get").at(-1);
  assert.notEqual(recheck, first, "the period is asked again");
  recheck?.answer.resolve(periodAnswer(2));
  await answered();
  assert.equal(onApply.mock.callCount(), 1);
});

/**
 * The phone sleeps past the answer's stale time: the clock moves on, but no
 * timer has run, so nothing has rendered the answer stale when Confirm is tapped.
 */
const confirmAfterSleep = async (calls: RpcCall[]) => {
  const first = callsTo(calls, "get").at(-1);
  mock.timers.setTime(Date.now() + 31_000);
  act(() => confirmButton().click());
  await settle();
  const recheck = callsTo(calls, "get").at(-1);
  assert.ok(recheck);
  assert.notEqual(recheck, first, "the period is asked again");
  return recheck;
};

test("after the phone sleeps, Confirm asks again and commits on the new answer only", async () => {
  const { calls, onApply } = await chooseCheckedPeriod(2);
  const recheck = await confirmAfterSleep(calls);
  assert.equal(onApply.mock.callCount(), 0, "nothing is committed on the old answer");
  assert.equal(confirmButton().getAttribute("aria-busy"), "true", "Confirm waits for it");

  recheck.answer.resolve(periodAnswer(2));
  await answered();
  assert.equal(onApply.mock.callCount(), 1);
});

test("after the phone sleeps, a new answer saying unavailable commits nothing", async () => {
  const { calls, onApply } = await chooseCheckedPeriod(2);
  const recheck = await confirmAfterSleep(calls);
  recheck.answer.resolve(periodAnswer(0));
  await answered();
  assert.equal(onApply.mock.callCount(), 0);
  assert.match(statusText(), new RegExp(dateSelection.availabilityUnavailable));
  assert.equal(confirmButton().disabled, true);
});

test("a failed check of the days never hides a known unavailable period, and Retry asks again only what failed", async () => {
  const { calls } = renderQuickAdd();
  // The network drops every check of the days still on its way.
  const failDays = () => {
    for (const call of callsTo(calls, "calendar")) call.answer.reject(new Error("offline"));
  };
  await answered();
  failDays();
  tapDay("2030-06-10");
  await answered();
  failDays();
  tapDay("2030-06-14");
  await answered();
  failDays();
  callsTo(calls, "get").at(-1)?.answer.resolve(periodAnswer(2));
  await answered();
  assert.match(statusText(), new RegExp(dateSelection.availabilityRetry));

  const days = callsTo(calls, "calendar").length;
  const periods = callsTo(calls, "get").length;
  const retry = [...document.querySelectorAll<HTMLButtonElement>('[role="status"] button')].find(
    (button) => button.textContent === dateSelection.availabilityRetry,
  );
  assert.ok(retry);
  act(() => retry.click());
  await answered();
  assert.equal(callsTo(calls, "calendar").length, days + 1, "the days are asked again");
  assert.equal(callsTo(calls, "get").length, periods, "the period's answer stands");

  failDays();
  tapDay("2030-06-11");
  await answered();
  failDays();
  tapDay("2030-06-15");
  await answered();
  failDays();
  callsTo(calls, "get").at(-1)?.answer.resolve(periodAnswer(0));
  await answered();
  assert.match(statusText(), new RegExp(dateSelection.availabilityUnavailable));
  assert.doesNotMatch(statusText(), new RegExp(dateSelection.availabilityRetry));
  assert.equal(confirmButton().disabled, true);
});

test("with a keyboard up around the sheet, Confirm stays in view: the calendar alone scrolls", async () => {
  // A phone's keyboard: the visible area shrinks under a focused text field.
  const visibleArea = Object.assign(new browser.EventTarget(), {
    width: PHONE.width,
    height: 420,
    offsetTop: 0,
    pageTop: 0,
  });
  Object.defineProperty(browser, "visualViewport", { value: visibleArea, configurable: true });
  const search = document.createElement("input");
  search.type = "search";
  document.body.append(search);
  search.focus();

  // An embed leaves the focus where it is, on the page's own field.
  render(
    <PeriodInteractionContext.Provider value={{ autoFocus: false, modal: false }}>
      <PeriodSheet open onOpenChange={() => {}} value={null} rules={RULES} onApply={() => {}} />
    </PeriodInteractionContext.Provider>,
  );
  await settle();
  assert.ok(document.querySelector("[data-virtual-keyboard-open]"), "the sheet sees the keyboard");

  const panel = document.querySelector('[data-slot="dialog-panel"]');
  const scroller = panel?.closest<HTMLElement>('[data-slot="scroll-area-viewport"]');
  assert.ok(scroller, "the calendar sits in a scroll area");
  assert.doesNotMatch(scroller.className, /contents/, "which keeps the scroll");
  const footer = confirmButton().closest<HTMLElement>('[data-slot="dialog-footer"]');
  assert.ok(footer);
  assert.equal(footer.closest('[data-slot="scroll-area-viewport"]'), null, "Confirm is not in it");
  const popup = footer.closest<HTMLElement>('[data-slot="dialog-popup"]');
  assert.ok(popup);
  assert.doesNotMatch(
    popup.className,
    /virtual-keyboard-open:overflow-y-auto/,
    "the sheet never scrolls its footer away",
  );
});
