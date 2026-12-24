import assert from "node:assert/strict";
import { describe, test } from "node:test";

import type { DurationRoundingMode } from "@louez/types";

import {
  billedPeriodCount,
  isMarketplaceBooking,
  isProductEligibleForPickupDayUnbilled,
  resolveBilledWindow,
  resolveReservationBilledWindow,
  shouldApplyPickupDayUnbilled,
  type BilledWindowProduct,
} from "./billed-window";
import { calculateSeasonalAwarePrice } from "./seasonal";
import { toStoreInstant } from "../util.store-instant";

const PARIS = "Europe/Paris";
const RULE = { enabled: true, cutoffTime: "16:00" };
/** A Paris wall-clock time. */
const paris = (local: string) => toStoreInstant(local, PARIS);

// Friday 2026-06-05 to Sunday 2026-06-07; DST starts in Paris on Sunday 2026-03-29.
const FRI = "2026-06-05";
const SAT = "2026-06-06";
const SUN = "2026-06-07";
const MON = "2026-06-08";

type Product = Parameters<typeof calculateSeasonalAwarePrice>[0] & BilledWindowProduct;

const daily = (durationRounding: DurationRoundingMode): Product => ({
  timezone: PARIS,
  basePrice: 20,
  basePeriodMinutes: 1440,
  deposit: 0,
  pricingKind: "duration",
  pricingMode: "day",
  enforceStrictTiers: false,
  durationRounding,
  tiers: [],
  rates: [],
});

const highSunday = [
  {
    id: "high",
    name: "High",
    startDate: SUN,
    endDate: SUN,
    basePrice: 30,
    tiers: [],
    rates: [],
  },
];

/** The line's price as every surface computes it: the rule decided, then the engine. */
const priceLine = (
  product: Product,
  start: Date,
  end: Date,
  seasons: Parameters<typeof calculateSeasonalAwarePrice>[1] = [],
) => {
  const pickupDayUnbilled = shouldApplyPickupDayUnbilled({
    start,
    end,
    timezone: PARIS,
    rule: RULE,
  });
  const window = resolveBilledWindow({ start, end, timezone: PARIS, pickupDayUnbilled, product });
  return {
    window,
    subtotal: calculateSeasonalAwarePrice(product, seasons, start, end, 1, window).subtotal,
    standard: calculateSeasonalAwarePrice(product, seasons, start, end, 1).subtotal,
  };
};

for (const rounding of ["exact", "ceil_day"] as const) {
  describe(`unbilled evening pickup at 20 EUR/day, ${rounding}`, () => {
    const product = daily(rounding);

    test("Fri 17:00 → Sun 18:00 bills Saturday and Sunday: 2 days, 40 EUR", () => {
      const line = priceLine(product, paris(`${FRI}T17:00`), paris(`${SUN}T18:00`));
      assert.equal(line.window?.days, 2);
      assert.deepEqual(line.window?.start, paris(`${SAT}T00:00`));
      assert.deepEqual(line.window?.end, paris(`${MON}T00:00`));
      assert.equal(line.subtotal, 40);
      // Without the rule: 49 hours.
      assert.equal(line.standard, rounding === "exact" ? 40.83 : 60);
    });

    test("Fri 17:00 → Sat 10:00 bills Saturday: 1 day, 20 EUR", () => {
      const line = priceLine(product, paris(`${FRI}T17:00`), paris(`${SAT}T10:00`));
      assert.equal(line.window?.days, 1);
      assert.equal(line.subtotal, 20);
    });

    test("Fri 10:00 → Sun 18:00: a pickup before the cutoff bills as standard", () => {
      const line = priceLine(product, paris(`${FRI}T10:00`), paris(`${SUN}T18:00`));
      assert.equal(line.window, null);
      assert.equal(line.subtotal, line.standard);
      assert.equal(line.subtotal, rounding === "exact" ? 46.67 : 60);
    });

    test("Fri 17:00 → Fri 22:00: the same day is never billed zero days", () => {
      const line = priceLine(product, paris(`${FRI}T17:00`), paris(`${FRI}T22:00`));
      assert.equal(line.window, null);
      assert.equal(line.subtotal, line.standard);
      assert.equal(line.subtotal, 20);
    });

    test("Sat 28/03 17:00 → Mon 30/03 18:00, across the change to summer time: 2 days exact, 40 EUR", () => {
      const line = priceLine(product, paris("2026-03-28T17:00"), paris("2026-03-30T18:00"));
      assert.equal(line.window?.days, 2);
      // A 47-hour window: Sunday lasts 23 hours.
      assert.equal((line.window!.end.getTime() - line.window!.start.getTime()) / 3_600_000, 47);
      assert.equal(line.subtotal, 40);
    });

    test("a 25-hour day, back to winter time, is one day too", () => {
      // Sunday 2026-10-25 lasts 25 hours in Paris.
      const line = priceLine(product, paris("2026-10-24T17:00"), paris("2026-10-26T09:00"));
      assert.equal(line.window?.days, 2);
      assert.equal(line.subtotal, 40);
    });

    test("Fri 17:00 → Sun 18:00 with Sunday in high season: Saturday at base, Sunday at high", () => {
      const start = paris(`${FRI}T17:00`);
      const end = paris(`${SUN}T18:00`);
      const window = resolveBilledWindow({
        start,
        end,
        timezone: PARIS,
        pickupDayUnbilled: true,
        product,
      });
      const result = calculateSeasonalAwarePrice(product, highSunday, start, end, 1, window);
      assert.deepEqual(
        result.segments.map((segment) => [segment.seasonalPricingId, segment.subtotal]),
        [
          [null, 20],
          ["high", 30],
        ],
      );
      assert.equal(result.subtotal, 50);
      assert.equal(result.isSeasonal, true);
    });

    test("a legacy day-priced product is billed the same days", () => {
      const legacy: Product = { ...product, basePeriodMinutes: null };
      const line = priceLine(legacy, paris(`${FRI}T17:00`), paris(`${SUN}T18:00`));
      assert.equal(line.subtotal, 40);
      assert.equal(line.standard, 60);
    });

    test("a duration tier applies to the days billed", () => {
      const tiered: Product = {
        ...product,
        basePeriodMinutes: null,
        tiers: [{ id: "t2", minDuration: 3, discountPercent: 50 }],
      };
      // Fri 17:00 → Mon 18:00 bills Sat, Sun and Mon: 3 days at -50 %.
      const line = priceLine(tiered, paris(`${FRI}T17:00`), paris(`${MON}T18:00`));
      assert.equal(line.window?.days, 3);
      assert.equal(line.subtotal, 30);
    });
  });
}

describe("products the rule never affects", () => {
  const start = paris(`${FRI}T17:00`);
  const end = paris(`${SUN}T18:00`);
  const cases: Array<[string, Product]> = [
    ["hourly", { ...daily("exact"), basePrice: 5, basePeriodMinutes: 60, pricingMode: "hour" }],
    ["half-day", { ...daily("exact"), basePrice: 12, basePeriodMinutes: 720 }],
    ["legacy hourly", { ...daily("exact"), basePeriodMinutes: null, pricingMode: "hour" }],
    ["flat rate", { ...daily("exact"), pricingKind: "fixed", basePeriodMinutes: null }],
  ];

  for (const [name, product] of cases) {
    test(`${name}: no billed window, the standard price`, () => {
      assert.equal(isProductEligibleForPickupDayUnbilled(product), false);
      const window = resolveBilledWindow({
        start,
        end,
        timezone: PARIS,
        pickupDayUnbilled: true,
        product,
      });
      assert.equal(window, null);
      assert.equal(
        calculateSeasonalAwarePrice(product, [], start, end, 1, window).subtotal,
        calculateSeasonalAwarePrice(product, [], start, end, 1).subtotal,
      );
    });
  }

  test("weekly and daily bases are eligible", () => {
    const duration = (pricingMode: "day" | "week" | null, basePeriodMinutes: number | null) =>
      isProductEligibleForPickupDayUnbilled({
        pricingKind: "duration",
        pricingMode,
        basePeriodMinutes,
      });
    assert.equal(duration(null, 1440), true);
    assert.equal(duration(null, 10080), true);
    assert.equal(duration("week", null), true);
    assert.equal(duration("day", null), true);
  });

  test("a line that does not say how it is priced bills its physical period", () => {
    const eligible = (product: BilledWindowProduct) =>
      isProductEligibleForPickupDayUnbilled(product);
    // No pricing kind: not known to be a duration price, whatever its period.
    assert.equal(
      eligible({ pricingKind: undefined, pricingMode: "day", basePeriodMinutes: 1440 }),
      false,
    );
    assert.equal(
      eligible({ pricingKind: null, pricingMode: "week", basePeriodMinutes: null }),
      false,
    );
    // A duration price with neither a base period nor a mode is not a day price.
    assert.equal(
      eligible({ pricingKind: "duration", pricingMode: undefined, basePeriodMinutes: undefined }),
      false,
    );
    assert.equal(
      eligible({ pricingKind: "duration", pricingMode: null, basePeriodMinutes: 0 }),
      false,
    );
    // A rate's base period decides over its mode.
    assert.equal(
      eligible({ pricingKind: "duration", pricingMode: "day", basePeriodMinutes: 720 }),
      false,
    );
    assert.equal(
      resolveBilledWindow({
        start,
        end,
        timezone: PARIS,
        pickupDayUnbilled: true,
        product: { pricingKind: undefined, pricingMode: "day", basePeriodMinutes: null },
      }),
      null,
    );
  });
});

describe("a mixed cart", () => {
  test("the daily product skips the pickup day, the hourly one bills its hours", () => {
    const start = paris(`${FRI}T17:00`);
    const end = paris(`${SUN}T18:00`);
    const lines: Product[] = [
      daily("exact"),
      { ...daily("exact"), basePrice: 2, basePeriodMinutes: 60, pricingMode: "hour" },
    ];
    const subtotals = lines.map((product) => {
      const window = resolveBilledWindow({
        start,
        end,
        timezone: PARIS,
        pickupDayUnbilled: true,
        product,
      });
      return calculateSeasonalAwarePrice(product, [], start, end, 1, window).subtotal;
    });
    // 2 days at 20; 49 hours at 2.
    assert.deepEqual(subtotals, [40, 98]);
    assert.equal(
      resolveReservationBilledWindow({
        start,
        end,
        timezone: PARIS,
        pickupDayUnbilled: true,
        products: lines,
      })?.days,
      2,
    );
  });
});

describe("the store's rule", () => {
  const rule = (cutoffTime: string) => ({ enabled: true, cutoffTime });
  const at = (local: string) => paris(local);

  test("a pickup at the cutoff time applies, one minute before does not", () => {
    const end = at(`${SUN}T18:00`);
    assert.equal(
      shouldApplyPickupDayUnbilled({ start: at(`${FRI}T16:00`), end, timezone: PARIS, rule: RULE }),
      true,
    );
    assert.equal(
      shouldApplyPickupDayUnbilled({ start: at(`${FRI}T15:59`), end, timezone: PARIS, rule: RULE }),
      false,
    );
  });

  test("reads the pickup time in the store's time zone", () => {
    // 15:30 UTC is 17:30 in Paris in June.
    const start = new Date(`${FRI}T15:30:00Z`);
    const end = new Date(`${SUN}T16:00:00Z`);
    assert.equal(shouldApplyPickupDayUnbilled({ start, end, timezone: PARIS, rule: RULE }), true);
    assert.equal(shouldApplyPickupDayUnbilled({ start, end, timezone: "UTC", rule: RULE }), false);
  });

  test("off, absent, or a return the same day: never applied", () => {
    const start = at(`${FRI}T17:00`);
    const end = at(`${SUN}T18:00`);
    assert.equal(
      shouldApplyPickupDayUnbilled({
        start,
        end,
        timezone: PARIS,
        rule: { ...RULE, enabled: false },
      }),
      false,
    );
    assert.equal(shouldApplyPickupDayUnbilled({ start, end, timezone: PARIS, rule: null }), false);
    assert.equal(
      shouldApplyPickupDayUnbilled({ start, end: at(`${FRI}T23:00`), timezone: PARIS, rule: RULE }),
      false,
    );
    assert.equal(
      shouldApplyPickupDayUnbilled({ start, end, timezone: PARIS, rule: rule("17:01") }),
      false,
    );
  });
});

describe("a price typed per period", () => {
  const start = paris(`${FRI}T17:00`);
  const end = paris(`${SUN}T18:00`);
  test("counts the billed days of a day-priced line, the hours of an hourly one", () => {
    const count = (pricingMode: "hour" | "day" | "week", pickupDayUnbilled: boolean) =>
      billedPeriodCount({
        start,
        end,
        timezone: PARIS,
        pickupDayUnbilled,
        pricingKind: "duration",
        pricingMode,
      });
    assert.equal(count("day", true), 2);
    assert.equal(count("day", false), 3);
    assert.equal(count("week", true), 1);
    assert.equal(count("hour", true), 49);
    assert.equal(
      billedPeriodCount({
        start,
        end,
        timezone: PARIS,
        pickupDayUnbilled: true,
        pricingKind: "fixed",
        pricingMode: "day",
      }),
      1,
    );
  });
});

describe("a midnight that daylight saving skips", () => {
  // America/Santiago moves to summer time at 00:00 on Sunday 2026-09-06:
  // that day starts at 01:00, 04:00 UTC.
  const SANTIAGO = "America/Santiago";
  const santiago = (local: string) => toStoreInstant(local, SANTIAGO);
  const product: Product = { ...daily("exact"), timezone: SANTIAGO };
  const highSundaySeptember = [
    { ...highSunday[0], startDate: "2026-09-06", endDate: "2026-09-06", basePrice: 40 },
  ];
  const start = santiago("2026-09-05T17:00");
  const end = santiago("2026-09-07T18:00");

  test("Sat 17:00 → Mon 18:00 bills Sunday at high season and Monday at base: 60 EUR", () => {
    const pickupDayUnbilled = shouldApplyPickupDayUnbilled({
      start,
      end,
      timezone: SANTIAGO,
      rule: RULE,
    });
    const window = resolveBilledWindow({
      start,
      end,
      timezone: SANTIAGO,
      pickupDayUnbilled,
      product,
    });
    assert.equal(window?.days, 2);
    assert.equal(window?.start.toISOString(), "2026-09-06T04:00:00.000Z");
    assert.equal(window?.end.toISOString(), "2026-09-08T03:00:00.000Z");

    const result = calculateSeasonalAwarePrice(product, highSundaySeptember, start, end, 1, window);
    assert.deepEqual(
      result.segments.map((segment) => [
        segment.seasonalPricingId,
        segment.subtotal,
        segment.durationMinutes,
      ]),
      [
        ["high", 40, 1440],
        [null, 20, 1440],
      ],
    );
    assert.equal(result.subtotal, 60);
  });

  test("the physical period starts Sunday's season where the gap ends", () => {
    const result = calculateSeasonalAwarePrice(product, highSundaySeptember, start, end, 1);
    assert.deepEqual(
      result.segments.map((segment) => [
        segment.seasonalPricingId,
        segment.startDate.toISOString(),
        segment.durationMinutes,
      ]),
      [
        [null, "2026-09-05T21:00:00.000Z", 420],
        ["high", "2026-09-06T04:00:00.000Z", 1380],
        [null, "2026-09-07T03:00:00.000Z", 1080],
      ],
    );
  });
});

describe("a store without a time zone", () => {
  test("reads its days and seasons in UTC, whatever the runtime's time zone", () => {
    const product: Product = { ...daily("exact"), timezone: undefined };
    const start = new Date(`${FRI}T17:00:00Z`);
    const end = new Date(`${SUN}T18:00:00Z`);
    const price = () => {
      const window = resolveBilledWindow({
        start,
        end,
        timezone: undefined,
        pickupDayUnbilled: true,
        product,
      });
      return {
        window,
        billed: calculateSeasonalAwarePrice(product, highSunday, start, end, 1, window),
        standard: calculateSeasonalAwarePrice(product, highSunday, start, end, 1),
      };
    };

    const runtimeZone = process.env.TZ;
    let byZone: Array<ReturnType<typeof price>>;
    try {
      byZone = ["UTC", "America/Los_Angeles", "Asia/Tokyo"].map((zone) => {
        process.env.TZ = zone;
        return price();
      });
    } finally {
      if (runtimeZone === undefined) delete process.env.TZ;
      else process.env.TZ = runtimeZone;
    }

    for (const result of byZone) assert.deepEqual(result, byZone[0]);
    const [utc] = byZone;
    assert.equal(utc.window?.start.toISOString(), `${SAT}T00:00:00.000Z`);
    // Saturday at 20, Sunday's high season at 30.
    assert.equal(utc.billed.subtotal, 50);
    assert.equal(utc.standard.segments[1]?.startDate.toISOString(), `${SUN}T00:00:00.000Z`);
  });
});

describe("a runtime whose own daylight saving skips the store's pickup time", () => {
  test("reads the pickup time on the store's clock, whatever the runtime's time zone", () => {
    // 02:30 in a UTC store, a time New York's clocks skip on 2026-03-08.
    const product: Product = { ...daily("ceil_day"), timezone: "UTC" };
    const start = new Date("2026-03-08T02:30:00Z");
    const end = new Date("2026-03-09T18:00:00Z");
    const price = () => {
      const pickupDayUnbilled = shouldApplyPickupDayUnbilled({
        start,
        end,
        timezone: "UTC",
        rule: { enabled: true, cutoffTime: "03:00" },
      });
      const window = resolveBilledWindow({
        start,
        end,
        timezone: "UTC",
        pickupDayUnbilled,
        product,
      });
      return {
        pickupDayUnbilled,
        subtotal: calculateSeasonalAwarePrice(product, [], start, end, 1, window).subtotal,
      };
    };

    const runtimeZone = process.env.TZ;
    try {
      for (const zone of ["UTC", "America/New_York"]) {
        process.env.TZ = zone;
        // Before the cutoff: both days billed.
        assert.deepEqual(price(), { pickupDayUnbilled: false, subtotal: 40 }, zone);
      }
    } finally {
      if (runtimeZone === undefined) delete process.env.TZ;
      else process.env.TZ = runtimeZone;
    }
  });
});

describe("a marketplace booking", () => {
  test("made by the marketplace, or through the storefront it links to", () => {
    assert.equal(isMarketplaceBooking({ source: "marketplace", salesChannel: null }), true);
    assert.equal(isMarketplaceBooking({ source: "online", salesChannel: "marketplace" }), true);
    assert.equal(isMarketplaceBooking({ source: "online", salesChannel: null }), false);
    assert.equal(isMarketplaceBooking({ source: "manual" }), false);
  });
});
