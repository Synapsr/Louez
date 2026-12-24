import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { describe, mock, test } from "node:test";

import type { LateFeeRule } from "@louez/types";

import type { PricingCatalogProduct } from "./catalogue-line-pricing";
import type { LateFeeInput, LateFeeLine, LateFeeQuote } from "./late-fee";

// The workspace packages are CommonJS to the ESM loader: their named exports
// are handed over through require.
const require = createRequire(import.meta.url);
mock.module("@louez/utils", { namedExports: require("@louez/utils") });

const { priceAddedTime } = await import("./added-time-pricing");
const { decideLateFee, quoteLateFee } = await import("./late-fee");

const PARIS = "Europe/Paris";

const product = (overrides: Partial<PricingCatalogProduct> = {}): PricingCatalogProduct => ({
  id: "bike",
  name: "Bike",
  description: null,
  images: [],
  price: 20,
  deposit: 0,
  pricingKind: "duration",
  pricingMode: "day",
  basePeriodMinutes: 1440,
  enforceStrictTiers: true,
  stockKind: "returnable",
  quantity: 5,
  trackUnits: false,
  bookingAttributeAxes: null,
  taxSettings: null,
  tiers: [],
  rates: [],
  seasonalPricings: [],
  timezone: PARIS,
  ...overrides,
});

const line = (overrides: Partial<LateFeeLine> = {}): LateFeeLine => ({
  id: "line",
  productId: "bike",
  quantity: 1,
  returning: 1,
  totalPrice: "40.00",
  taxRate: null,
  taxAmount: null,
  totalExclTax: null,
  taxExempt: false,
  pricingBreakdown: null,
  ...overrides,
});

const RENTAL_RATE: LateFeeRule = {
  method: "rental_rate",
  amount: null,
  graceMinutes: 60,
  cap: null,
};
const DAILY: LateFeeRule = {
  method: "fixed_per_day",
  amount: "15.00",
  graceMinutes: 60,
  cap: "40.00",
};

/** Wednesday 3 July 2030, 18:00 in Paris, to Friday 5 July, 18:00. */
const START = new Date("2030-07-03T16:00:00Z");
const DUE = new Date("2030-07-05T16:00:00Z");
const after = (hours: number, minutes = 0) =>
  new Date(DUE.getTime() + (hours * 60 + minutes) * 60_000);

const input = (overrides: Partial<LateFeeInput> = {}): LateFeeInput => ({
  rule: RENTAL_RATE,
  rental: {
    startDate: START,
    endDate: DUE,
    pickupDayUnbilled: false,
    taxDisplayMode: "inclusive",
    subtotalAmount: "40.00",
    discountAmount: "0.00",
  },
  currency: "EUR",
  settings: { timezone: PARIS },
  lines: [line()],
  catalog: new Map([["bike", product()]]),
  returnedAt: after(24),
  counted: [],
  ...overrides,
});

const computed = (quote: LateFeeQuote) => quote.computedAmount;

describe("an amount per day", () => {
  const daily = (returnedAt: Date, counted: LateFeeInput["counted"] = []) =>
    quoteLateFee(input({ rule: DAILY, returnedAt, counted }));

  test("a return within the grace period costs nothing, then a day is counted once started", () => {
    assert.equal(computed(daily(after(0, 45))), "0.00");
    assert.equal(computed(daily(after(24, 30))), "15.00");
    assert.equal(computed(daily(after(25, 30))), "30.00");
  });

  test("the grace period ends to the minute", () => {
    assert.equal(daily(after(1)).late, false);
    assert.equal(computed(daily(after(1, 1))), "15.00");
    assert.equal(computed(daily(after(25))), "15.00");
    assert.equal(computed(daily(after(25, 1))), "30.00");
  });

  test("a later return is charged the days its earlier ones did not count, up to the cap", () => {
    const first = daily(after(24, 30));
    assert.equal(computed(first), "15.00");
    const second = daily(after(4 * 24, 30), [{ computedAmount: "15.00", amount: "15.00" }]);
    assert.equal(computed(second), "25.00");
    assert.equal(second.maxAmount, "25.00");
  });

  test("a fee the store cancelled is never charged again by a later return", () => {
    const second = daily(after(2 * 24, 30), [{ computedAmount: "15.00", amount: "0.00" }]);
    assert.equal(computed(second), "15.00");
    assert.equal(second.maxAmount, "40.00");
  });

  test("a change of clocks adds no day", () => {
    // Clocks go back on Sunday 27 October 2030: 25 hours from Saturday 18:00 to Sunday 18:00.
    const due = new Date("2030-10-26T16:00:00Z");
    const rental = { ...input().rental, startDate: new Date("2030-10-24T16:00:00Z"), endDate: due };
    const at = (iso: string) =>
      quoteLateFee(
        input({ rule: { ...DAILY, graceMinutes: 0 }, rental, returnedAt: new Date(iso) }),
      );
    assert.equal(computed(at("2030-10-27T17:00:00Z")), "15.00");
    assert.equal(computed(at("2030-10-27T17:01:00Z")), "30.00");
    // And forward on Sunday 31 March: 23 hours.
    const spring = new Date("2030-03-30T17:00:00Z");
    const later = quoteLateFee(
      input({
        rule: { ...DAILY, graceMinutes: 0 },
        rental: { ...rental, startDate: new Date("2030-03-28T17:00:00Z"), endDate: spring },
        returnedAt: new Date("2030-03-31T16:01:00Z"),
      }),
    );
    assert.equal(computed(later), "30.00");
  });

  test("is one row for the return, taxed at the store's rate", () => {
    const quote = quoteLateFee(
      input({
        rule: DAILY,
        settings: {
          timezone: PARIS,
          tax: { enabled: true, defaultRate: 20, displayMode: "inclusive" },
        },
        lines: [line(), line({ id: "other" })],
        returnedAt: after(2),
      }),
    );
    assert.deepEqual(quote.rows, [
      { reservationItemId: null, quantity: null, taxRate: "20.00", computedAmount: "15.00" },
    ]);
  });
});

describe("the rental's own prices", () => {
  /** What an extension to `end` adds to the lines, before any tax. */
  const supplement = (from: LateFeeInput, end: Date) => {
    const price = priceAddedTime({
      catalog: from.catalog,
      rental: from.rental,
      lines: from.lines.map((entry) => ({
        productId: entry.productId ?? "",
        quantity: entry.quantity,
        extended: entry.returning,
      })),
      end,
    });
    assert.ok(price);
    const total = (lines: ReadonlyArray<{ subtotal: number }>) =>
      lines.reduce((sum, entry) => sum + entry.subtotal, 0);
    return (total(price.lines) - total(price.original.lines)).toFixed(2);
  };

  test("cost what an extension to the same hour adds, the grace period left out", () => {
    const seasonal = product({
      enforceStrictTiers: false,
      rates: [{ id: "three", period: 3 * 1440, price: 50, displayOrder: 0 }],
      seasonalPricings: [
        {
          id: "high",
          name: "High",
          startDate: "2030-07-06",
          endDate: "2030-08-31",
          basePrice: 32,
          tiers: [],
          rates: [],
        },
      ],
    });
    for (const [name, entry] of [
      ["whole periods", product()],
      ["in proportion", product({ enforceStrictTiers: false })],
      ["whole days", product({ enforceStrictTiers: false, durationRounding: "ceil_day" })],
      ["a season and a tier", seasonal],
      ["by the hour", product({ price: 2, pricingMode: "hour", basePeriodMinutes: 60 })],
    ] as const) {
      const catalog = new Map([["bike", entry]]);
      const booked = priceAddedTime({
        catalog,
        rental: input().rental,
        lines: [{ productId: "bike", quantity: 2, extended: 2 }],
        end: after(1),
      });
      const lines = [
        line({
          quantity: 2,
          returning: 2,
          totalPrice: booked?.original.lines[0]?.subtotal.toFixed(2) ?? "",
        }),
      ];
      for (const [hours, minutes] of [
        [1, 1],
        [5, 30],
        [25, 0],
        [27, 15],
        [73, 0],
      ] as const) {
        const from = input({ catalog, lines, returnedAt: after(hours, minutes) });
        assert.equal(
          computed(quoteLateFee(from)),
          supplement(from, after(hours - 1, minutes)),
          `${name}, ${hours} h ${minutes}`,
        );
      }
    }
  });

  test("a pickup day not billed stays so: only the days added are charged", () => {
    const from = input({
      rental: { ...input().rental, pickupDayUnbilled: true },
      returnedAt: after(20),
    });
    assert.equal(computed(quoteLateFee(from)), "20.00");
  });

  test("only what comes back with the return is charged", () => {
    const from = input({ lines: [line({ quantity: 3, returning: 2, totalPrice: "120.00" })] });
    assert.equal(computed(quoteLateFee(from)), "40.00");
    assert.equal(quoteLateFee(from).rows[0]?.quantity, 2);
  });

  test("a cheaper tier reached never gives money back", () => {
    const tiered = product({
      rates: [
        { id: "two", period: 2 * 1440, price: 40, displayOrder: 0 },
        { id: "three", period: 3 * 1440, price: 30, displayOrder: 1 },
      ],
    });
    const quote = quoteLateFee(input({ catalog: new Map([["bike", tiered]]) }));
    assert.equal(computed(quote), "0.00");
    assert.equal(quote.late, true);
  });

  test("a line that gets cheaper takes off what the others add, as in the extension's total", () => {
    // Two days booked, a third late: A goes from 40 to 60, B from 40 to 30. 80 becomes 90.
    const catalog = new Map([
      ["a", product({ id: "a" })],
      [
        "b",
        product({
          id: "b",
          rates: [
            { id: "two", period: 2 * 1440, price: 40, displayOrder: 0 },
            { id: "three", period: 3 * 1440, price: 30, displayOrder: 1 },
          ],
        }),
      ],
    ]);
    const from = input({
      rule: { ...RENTAL_RATE, graceMinutes: 0 },
      catalog,
      rental: { ...input().rental, subtotalAmount: "80.00" },
      lines: [line({ id: "a", productId: "a" }), line({ id: "b", productId: "b" })],
      returnedAt: after(24),
    });
    const quote = quoteLateFee(from);
    assert.equal(supplement(from, after(24)), "10.00");
    assert.equal(computed(quote), "10.00");
    assert.deepEqual(
      quote.rows.map((row) => [row.reservationItemId, row.computedAmount]),
      [
        ["a", "10.00"],
        ["b", "0.00"],
      ],
    );
    // Brought back alone, the line that gets cheaper costs nothing, and gives nothing back.
    const alone = quoteLateFee({ ...from, lines: [line({ id: "b", productId: "b" })] });
    assert.equal(computed(alone), "0.00");
  });

  test("a price typed by hand, changed since or without its product is charged in proportion", () => {
    const breakdown = {
      basePrice: 30,
      effectivePrice: 30,
      duration: 2,
      pricingMode: "day",
      pricingKind: "duration",
      discountPercent: null,
      discountAmount: 0,
      tierApplied: null,
      taxRate: null,
      taxAmount: null,
      subtotalExclTax: null,
      subtotalInclTax: null,
    } as const;
    // 48 hours booked, 24 charged: half the agreed price.
    for (const entry of [
      line({ totalPrice: "60.00", pricingBreakdown: { ...breakdown, isManualOverride: true } }),
      line({ totalPrice: "60.00" }),
      line({ totalPrice: "60.00", productId: "gone" }),
      line({ totalPrice: "60.00", productId: null, pricingBreakdown: breakdown }),
    ]) {
      assert.equal(
        computed(quoteLateFee(input({ lines: [entry], returnedAt: after(25) }))),
        "30.00",
      );
    }
  });

  test("a discounted rental is charged in proportion to what the customer agreed to pay", () => {
    const from = input({
      rental: { ...input().rental, discountAmount: "10.00" },
      returnedAt: after(25),
    });
    assert.equal(computed(quoteLateFee(from)), "15.00");
  });

  test("a flat rate costs nothing more, whatever became of its product", () => {
    const flat = product({ pricingKind: "fixed", basePeriodMinutes: null });
    assert.equal(computed(quoteLateFee(input({ catalog: new Map([["bike", flat]]) }))), "0.00");
    const gone = line({
      productId: "gone",
      pricingBreakdown: {
        basePrice: 40,
        effectivePrice: 40,
        duration: 1,
        pricingMode: "day",
        pricingKind: "fixed",
        discountPercent: null,
        discountAmount: 0,
        tierApplied: null,
        taxRate: null,
        taxAmount: null,
        subtotalExclTax: null,
        subtotalInclTax: null,
      },
    });
    assert.equal(computed(quoteLateFee(input({ lines: [gone] }))), "0.00");
  });

  test("a rental priced before tax is charged tax included, at each line's own rate", () => {
    const quote = quoteLateFee(
      input({
        rental: { ...input().rental, taxDisplayMode: "exclusive", subtotalAmount: "80.00" },
        settings: {
          timezone: PARIS,
          tax: { enabled: true, defaultRate: 20, displayMode: "exclusive" },
        },
        lines: [
          line({ taxRate: "20.00", taxAmount: "8.00", totalExclTax: "40.00" }),
          line({ id: "book", taxRate: "5.50", taxAmount: "2.20", totalExclTax: "40.00" }),
        ],
        returnedAt: after(25),
      }),
    );
    assert.deepEqual(
      quote.rows.map((row) => [row.reservationItemId, row.taxRate, row.computedAmount]),
      [
        ["line", "20.00", "24.00"],
        ["book", "5.50", "21.10"],
      ],
    );
    assert.equal(quote.computedAmount, "45.10");
  });

  test("yen have no decimals, and the lines still add up to the fee", () => {
    const from = input({
      currency: "JPY",
      lines: [
        line({ id: "a", totalPrice: "1000.00", productId: null }),
        line({ id: "b", totalPrice: "1000.00", productId: null }),
        line({ id: "c", totalPrice: "1000.00", productId: null }),
      ],
      rule: { ...RENTAL_RATE, cap: "100.00" },
      returnedAt: after(25),
    });
    const quote = quoteLateFee(from);
    assert.equal(quote.computedAmount, "100.00");
    assert.deepEqual(
      quote.rows.map((row) => row.computedAmount),
      ["34.00", "33.00", "33.00"],
    );
  });
});

describe("what a return charges", () => {
  const quote = quoteLateFee(
    input({ returnedAt: after(25), rule: { ...RENTAL_RATE, cap: "50.00" } }),
  );
  const amounts = (decision: ReturnType<typeof decideLateFee>) =>
    decision.ok
      ? [decision.outcome, decision.amount, decision.rows.map((row) => row.amount)]
      : null;

  test("the rule's amount, the store's own, or nothing", () => {
    assert.deepEqual(amounts(decideLateFee(quote, undefined, "EUR")), [
      "applied",
      "20.00",
      ["20.00"],
    ]);
    assert.deepEqual(amounts(decideLateFee(quote, { amount: "35" }, "EUR")), [
      "applied",
      "35.00",
      ["35.00"],
    ]);
    assert.deepEqual(amounts(decideLateFee(quote, { waive: true, reason: "goodwill" }, "EUR")), [
      "waived",
      "0.00",
      ["0.00"],
    ]);
  });

  test("nothing is charged of a fee only by cancelling it, with a reason", () => {
    for (const amount of ["0", "0.00"]) {
      assert.deepEqual(decideLateFee(quote, { amount }, "EUR"), {
        ok: false,
        refusal: { code: "reason_required", computed: "20.00" },
      });
    }
  });

  test("never above the cap, nor with decimals the currency does not have", () => {
    assert.deepEqual(decideLateFee(quote, { amount: "50.01" }, "EUR"), {
      ok: false,
      refusal: { code: "above_cap", maxAmount: "50.00" },
    });
    assert.deepEqual(decideLateFee(quote, { amount: "20.50" }, "JPY"), {
      ok: false,
      refusal: { code: "too_precise" },
    });
  });

  test("a return in time refuses a fee, and lets one of zero through", () => {
    const inTime = quoteLateFee(input({ returnedAt: after(0, 30) }));
    for (const request of [{ amount: "10.00" }, { waive: true, reason: "goodwill" }] as const) {
      assert.deepEqual(decideLateFee(inTime, request, "EUR"), {
        ok: false,
        refusal: { code: "not_late" },
      });
    }
    assert.deepEqual(amounts(decideLateFee(inTime, { amount: "0.00" }, "EUR")), [
      "none",
      "0.00",
      [],
    ]);
  });

  test("seven days after the due date, it is proposed and charged only when asked", () => {
    const before = quoteLateFee(input({ returnedAt: after(7 * 24, -1) }));
    assert.equal(before.suggestedOnly, false);
    const late = quoteLateFee(input({ returnedAt: after(7 * 24) }));
    assert.equal(late.suggestedOnly, true);
    assert.equal(late.computedAmount, "140.00");
    assert.deepEqual(amounts(decideLateFee(late, undefined, "EUR")), [
      "suggested",
      "0.00",
      ["0.00"],
    ]);
    assert.deepEqual(amounts(decideLateFee(late, { amount: "140.00" }, "EUR")), [
      "applied",
      "140.00",
      ["140.00"],
    ]);
  });

  test("an amount typed where the rule gives none goes on the return's first line", () => {
    const flat = product({ pricingKind: "fixed", basePeriodMinutes: null });
    const nothing = quoteLateFee(
      input({
        catalog: new Map([["bike", flat]]),
        lines: [line(), line({ id: "other" })],
      }),
    );
    assert.deepEqual(amounts(decideLateFee(nothing, { amount: "12.00" }, "EUR")), [
      "applied",
      "12.00",
      ["12.00"],
    ]);
  });
});
