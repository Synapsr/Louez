import assert from "node:assert/strict";
import test from "node:test";

import {
  buildCounterModel,
  READ_ONLY_COUNTER_ACTIONS,
  shortName,
  type CounterFormat,
  type CounterInput,
} from "./util.reservation-counter";

// The words are their keys (and values): the reading, not the wording, is tested.
const format: CounterFormat = {
  t: (key, values) => (values ? `${key} ${JSON.stringify(values)}` : key),
  money: (amount) => `€${amount.toFixed(2)}`,
  dateTime: (date) => date.toISOString().slice(0, 16),
  fullDateTime: (date) => date.toISOString(),
  dateShort: (date) => date.toISOString().slice(0, 10),
  time: (date) => date.toISOString().slice(11, 16),
  day: (date) => date.toISOString().slice(0, 10),
  relative: () => "soon",
  span: (ms) => `${Math.round(ms / 60_000)} min`,
  late: (ms) => `${Math.round(ms / 60_000)} min`,
  isToday: (date) => date.toISOString().slice(0, 10) === NOW.toISOString().slice(0, 10),
  length: () => "1 day",
};

const NOW = new Date("2031-06-10T09:00:00Z");

const input = (overrides: Partial<CounterInput> = {}): CounterInput => ({
  status: "confirmed",
  now: NOW,
  startDate: new Date("2031-06-10T10:00:00Z"),
  endDate: new Date("2031-06-11T10:00:00Z"),
  createdAt: new Date("2031-06-01T09:00:00Z"),
  updatedAt: new Date("2031-06-01T09:00:00Z"),
  customerNotes: null,
  activity: [],
  contractSigned: true,
  contractSignatureMode: "recommended",
  preparationEnabled: false,
  prepared: false,
  inspectable: false,
  inspectionMode: "optional",
  hasDepartureInspection: false,
  hasReturnInspection: false,
  money: {
    rentalTotal: 100,
    rentalPaid: 100,
    rentalDue: 0,
    rentalOverpaid: 0,
    damageFees: 0,
    lateFeeDue: 0,
    hasOnlinePaymentPending: false,
    deposit: {
      amount: 0,
      collected: 0,
      returned: 0,
      held: 0,
      stillToReturn: 0,
      hasLiveHold: false,
      holdExpiresAt: null,
      status: null,
      holdUnconfirmed: false,
    },
  },
  hasCard: false,
  stripeConfigured: true,
  hasEmail: true,
  stock: undefined,
  canGenerateInvoice: false,
  invoiceNumber: null,
  dateRequest: null,
  openDisputeAmount: null,
  canReturnInPart: true,
  delivers: false,
  ...overrides,
});

test("a request the stock covers says so, and accepts plainly", () => {
  const model = buildCounterModel(
    input({
      status: "pending",
      stock: { state: "free" },
      money: { ...input().money, rentalPaid: 0, rentalDue: 100 },
    }),
    format,
  );
  assert.equal(model.phase, "pending");
  assert.equal(model.primary?.kind, "accept");
  assert.equal(model.primary?.warning, false);
  assert.equal(model.quietNote, "counter.quiet.inStock");
  assert.equal(model.quietDone, true);
  assert.deepEqual(model.points, []);
});

test("a request short on stock accepts anyway, in the warning tone, the shortfall first", () => {
  const model = buildCounterModel(
    input({
      status: "pending",
      stock: {
        state: "short",
        lines: [{ label: "Kayak", requested: 3, available: 1 }],
        bufferLines: [],
        minutes: 30,
      },
    }),
    format,
  );
  assert.equal(model.primary?.label, "counter.primary.acceptAnyway");
  assert.equal(model.primary?.warning, true);
  assert.equal(model.points[0]?.id, "stock");
  assert.equal(model.points[0]?.action, "see-planning");
  assert.equal(model.points[0]?.warning, true);
});

test("a held unit taken since is reassigned: no override passes it", () => {
  const model = buildCounterModel(
    input({ status: "pending", stock: { state: "units", identifiers: ["K-01", "K-02"] } }),
    format,
  );
  assert.equal(model.primary?.warning, false);
  assert.equal(model.points[0]?.action, "reassign-units");
});

test("a stock check that could not run is never read as free", () => {
  const model = buildCounterModel(input({ status: "pending", stock: null }), format);
  assert.equal(model.quietNote, null);
  assert.equal(model.points[0]?.label, "counter.point.stockUnchecked");
});

test("a request whose online payment runs offers no transition", () => {
  const model = buildCounterModel(
    input({
      status: "pending",
      money: { ...input().money, hasOnlinePaymentPending: true },
    }),
    format,
  );
  assert.equal(model.phase, "pending-payment");
  assert.equal(model.primary, null);
});

test("on the pickup day the balance is the Cash split, and the button counts it", () => {
  const model = buildCounterModel(
    input({
      contractSigned: false,
      contractSignatureMode: "required",
      money: { ...input().money, rentalPaid: 40, rentalDue: 60 },
    }),
    format,
  );
  assert.equal(model.phase, "confirmed-today");
  assert.equal(model.cashAmount, 60);
  assert.equal(model.primary?.kind, "pickup");
  // Points still open: counted in the label, the button stays ink.
  assert.equal(model.primary?.warning, undefined);
  assert.match(model.primary?.label ?? "", /"count":2/);
  const contract = model.points.find((point) => point.id === "contract");
  assert.equal(contract?.action, "sign-in-store");
  assert.equal(contract?.blocking, true);
  assert.equal(
    model.points.some((point) => point.id === "due"),
    false,
  );
});

test("ahead of the day, an unprepared booking is marked prepared once, never twice", () => {
  const model = buildCounterModel(
    input({
      startDate: new Date("2031-06-14T10:00:00Z"),
      preparationEnabled: true,
      prepared: false,
    }),
    format,
  );
  assert.equal(model.phase, "confirmed-ahead");
  assert.equal(model.primary?.kind, "mark-prepared");
  assert.equal(model.secondary?.kind, "pickup");
  assert.equal(
    model.points.some((point) => point.id === "preparation"),
    false,
  );
});

test("a required departure inspection blocks, and a deposit without a card asks for a link", () => {
  const model = buildCounterModel(
    input({
      startDate: new Date("2031-06-14T10:00:00Z"),
      inspectable: true,
      inspectionMode: "required",
      money: {
        ...input().money,
        deposit: { ...input().money.deposit, amount: 300 },
      },
    }),
    format,
  );
  const inspection = model.points.find((point) => point.id === "inspection");
  assert.equal(inspection?.blocking, true);
  assert.equal(model.points.find((point) => point.id === "deposit")?.action, "request-deposit");
});

test("a completed booking's first thing left becomes the transition, the rest points", () => {
  const model = buildCounterModel(
    input({
      status: "completed",
      canGenerateInvoice: true,
      money: {
        ...input().money,
        deposit: { ...input().money.deposit, amount: 300, held: 300, stillToReturn: 300 },
      },
    }),
    format,
  );
  assert.equal(model.primary?.kind, "give-back-deposit");
  assert.deepEqual(
    model.points.map((point) => point.action),
    ["generate-invoice"],
  );
});

test("late fees still owed come before the deposit goes back or its hold is released", () => {
  const { money } = input();
  const model = buildCounterModel(
    input({
      status: "completed",
      money: { ...money, lateFeeDue: 30, deposit: { ...money.deposit, hasLiveHold: true } },
    }),
    format,
  );
  assert.equal(model.primary?.kind, "late-fee");
  assert.deepEqual(
    model.points.map((point) => point.id),
    ["hold"],
  );
});

test("a settled completed booking says so", () => {
  const model = buildCounterModel(input({ status: "completed" }), format);
  assert.equal(model.primary, null);
  assert.equal(model.quietNote, "counter.quiet.allSettled");
});

test("a cancelled booking that kept money offers its refund", () => {
  const model = buildCounterModel(input({ status: "cancelled" }), format);
  assert.equal(model.primary?.kind, "refund");
});

test("a return date asked for leads the open points, its decline under the chevron", () => {
  const model = buildCounterModel(
    input({ status: "ongoing", dateRequest: { dateLabel: "14 Jun", reason: null } }),
    format,
  );
  assert.equal(model.points[0]?.action, "review-date-change");
  assert.equal(model.points[0]?.more?.[0]?.id, "decline-date-change");
});

test("a member who may not write keeps the actions that only read", () => {
  assert.ok(READ_ONLY_COUNTER_ACTIONS.has("view-payments"));
  assert.ok(!READ_ONLY_COUNTER_ACTIONS.has("release-hold"));
  assert.equal(shortName("Malo Tanguy"), "Malo T.");
  assert.equal(shortName(null), null);
});

test("the partial return under Confirm return says why it cannot run", () => {
  const model = buildCounterModel(input({ status: "ongoing", canReturnInPart: false }), format);
  const partial = model.primary?.more?.find((choice) => choice.id === "partial-return");
  assert.equal(partial?.disabledReason, "counter.disabled.nothingInPart");
  const open = buildCounterModel(input({ status: "ongoing" }), format);
  assert.equal(
    open.primary?.more?.find((choice) => choice.id === "partial-return")?.disabledReason,
    undefined,
  );
});

test("a customer without an e-mail still gets a payment link and the quote's link", () => {
  const ahead = buildCounterModel(
    input({
      hasEmail: false,
      startDate: new Date("2031-06-14T10:00:00Z"),
      money: { ...input().money, rentalPaid: 40, rentalDue: 60 },
    }),
    format,
  );
  assert.equal(ahead.points.find((point) => point.id === "due")?.disabledReason, undefined);
  const quote = buildCounterModel(input({ status: "quote", hasEmail: false }), format);
  assert.equal(quote.points.find((point) => point.id === "copy")?.disabledReason, undefined);
});

test("the pickup says « Hand over » everywhere, with what is still open", () => {
  const model = buildCounterModel(
    input({ money: { ...input().money, rentalPaid: 40, rentalDue: 60 } }),
    format,
  );
  assert.equal(model.primary?.kind, "pickup");
  assert.equal(model.primary?.label, 'counter.primary.handOverOpen {"count":1}');
});

test("a request's start date never breaks inside its parenthesis", () => {
  const model = buildCounterModel(
    input({ status: "pending", startDate: new Date("2031-06-14T10:00:00Z") }),
    { ...format, day: () => "Sat 14 Jun" },
  );
  assert.ok(model.subtitle?.includes("Sat 14 Jun"));
});

test("the headline says how far off or how late, never the date the sentence gives", () => {
  const ahead = buildCounterModel(input({ startDate: new Date("2031-06-14T10:00:00Z") }), format);
  assert.equal(ahead.title, 'counter.phase.pickupIn {"relative":"soon"}');
  assert.equal(ahead.subtitle, null);
  const late = buildCounterModel(input({ startDate: new Date("2031-06-09T09:00:00Z") }), format);
  assert.equal(late.title, 'counter.phase.customerLate {"span":"1440 min"}');
  assert.equal(late.subtitle, null);
  const out = buildCounterModel(input({ status: "ongoing" }), format);
  assert.equal(out.title, 'counter.phase.backIn {"relative":"soon"}');
  assert.equal(out.subtitle, null);
  const back = buildCounterModel(
    input({
      status: "completed",
      activity: [{ activityType: "returned", createdAt: NOW, user: { name: "Anaïs Guérin" } }],
    }),
    format,
  );
  assert.equal(
    back.title,
    `counter.phase.returnedByName ${JSON.stringify({ name: shortName("Anaïs Guérin") })}`,
  );
});

test("a delivery late or ahead is the store's to make, not the customer's", () => {
  const late = buildCounterModel(
    input({ delivers: true, startDate: new Date("2031-06-09T09:00:00Z") }),
    format,
  );
  assert.equal(late.title, 'counter.phase.deliveryLate {"span":"1440 min"}');
  const today = buildCounterModel(input({ delivers: true }), format);
  assert.equal(today.title, 'counter.phase.deliveryIn {"relative":"soon"}');
});
