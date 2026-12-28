# Rate-Based Pricing Method

## Pricing kind: duration vs fixed

The per-product enum `pricingKind` (DB column `products.pricing_kind`, values `duration` | `fixed`, default `duration`) decides whether duration enters the price calculation at all.

- `duration`: everything below applies (V1 legacy tiers, V2 rate-based, seasonal pricing).
- `fixed` ("Forfait"): the line subtotal is `price × quantity`, full stop. `basePeriodMinutes` is `null`, pricing tiers and seasonal pricing are absent (product create/update purges them), and `enforceStrictTiers` is ignored. Deposits remain supported. Inventory is a separate axis: `stockKind=returnable` keeps time-window availability, `stockKind=consumable` decrements on confirmation, and `stockKind=untracked` has no quantity limit. Every calculation entry point (`calculateRentalPrice`, `calculateRateBasedPrice`, `calculateSeasonalAwarePrice`, `calculateCartItemPrice`) short-circuits through `calculateFixedPrice` when `isFixedPriceProduct` matches, and the resulting `PricingBreakdown` carries `pricingKind: 'fixed'` with `duration: 1`.

The rest of this document describes `duration` products only.

## Overview

Rate-based products (`basePeriodMinutes > 0`) have a base price/period and optional additional pricing tiers. Each tier defines a fixed price for a specific duration period (in minutes).

Example:

- Base: 20€ / 4h (basePeriodMinutes=240)
- Tier 1: 50€ / 1j (period=1440)
- Tier 2: 92.8€ / 2j (period=2880)
- Tier 3: 160€ / 3j (period=4320)

## Two Modes: `enforceStrictTiers`

The per-product boolean `enforceStrictTiers` (DB column `products.enforce_strict_tiers`) controls how prices are calculated.

### Mode 1: Strict (enforceStrictTiers = true) — DEFAULT for new products

**UI choice**: "Par périodes entières". The choice is visible with a single base rate.

Only exact tier durations are valid rental periods. If the rental duration falls between tiers, snap UP to the next tier and charge that tier's price.

**Algorithm**:

1. Collect all available periods: [basePeriodMinutes, ...tier.period]
2. Find the smallest period ≥ rental duration
3. Charge that tier's exact price

**Example**: Duration = 2j 2h (3000 min)

- Available: [240, 1440, 2880, 4320, 15840]
- Smallest ≥ 3000 → 4320 (3j)
- Price = 160€

**Edge case**: Duration > all tiers → bill whole multiples of the largest tier.

### Mode 2: Progressive (enforceStrictTiers = false) — DEFAULT for legacy products

**UI choice**: "Au prorata". The first base period remains the minimum charge.

Linear interpolation between adjacent tiers. Each tier is an anchor point on a price/duration curve. Between two consecutive tiers, the price transitions in a straight line from one to the next.

**Algorithm**:

1. Collect all rates (base included), sorted by period ascending
2. For duration d:
   - If d ≤ smallest period → charge the smallest period's price (base minimum)
   - If d matches a tier exactly → charge that tier's exact price
   - If d falls between tier A and tier B (consecutive):
     `ratio = (d - A.period) / (B.period - A.period)`
     `price = A.price + (B.price - A.price) × ratio`
   - If d > largest tier → extrapolate at the largest tier's per-minute rate:
     `price = largest.price / largest.period × d`

**Example**: Duration = 12h (720 min)

- Between base(240, 20€) and 1j(1440, 50€)
- ratio = (720 - 240) / (1440 - 240) = 0.4
- Price = 20 + (50 - 20) × 0.4 = 32€

**Example**: Duration = 4j (5760 min), last tier is 3j(4320, 160€)

- Beyond last tier → 160 / 4320 × 5760 = 213.33€

**Edge case**: Duration < smallest period (including base) → charge 1 full base period.

**Single-rate behavior**:
If only the base rate is defined:

- strict mode bills whole base periods,
- progressive mode bills proportionally using the base rate per minute.

**Guarantees**:

- Tier prices are respected exactly at tier boundaries
- Continuous curve (no price cliffs)
- Monotonically non-decreasing (longer never costs less, given non-decreasing tier prices)

## Original Subtotal (reference price without discounts)

The reference uses the same billing mode as the charged price:

- Strict: round the duration up to whole base periods, then multiply by the base price and quantity.
- Progressive: apply the base rate proportionally, with one base period as the minimum. Round the price per item before multiplying by quantity, as for the charged subtotal.

This keeps proration out of advertised discounts. A single rate of 15 EUR per week over 14 days and 2 hours costs 30.18 EUR in progressive mode, with the same reference price and no savings. Additional discounted rates can still produce savings against this reference.

## Savings & Reduction Percent

- `savings = max(0, originalSubtotal - subtotal)`
- `reductionPercent = (savings / originalSubtotal) × 100` (only if savings > 0)

## The time zone of a price

A price that counts calendar days (a season, an unbilled pickup day) depends on where the midnights fall. A reservation records the time zone its price was counted in (`reservations.pricing_timezone`): the store's when it is created, and again whenever its dates change. An edit that leaves the dates alone, an extension, a late fee and the pricing guard read the recorded zone, so a store that changes its time zone changes neither the price nor the billed period of a reservation it already has. A reservation created before the column existed reads the store's zone until the store changes it, which first records the zone it leaves on every such reservation, in the same transaction (`keepReservationPrices`).

A promotion is another matter: it is in force on a day of the store's calendar, today. Whether it applies to a line priced now is read in the store's current zone (Paris for a store without one), even when the days of that line are counted in the recorded zone (`promotionTimezone`, `storePromotionTimezone`).

## Seasonal pricing

Season dates use the store timezone, UTC for a store without one, on the server and in the browser alike. Dates and times, the pickup's cutoff time included, are read on the store's clock by Intl (`store-days.ts`), never from a Date in the runtime's zone, which the runtime's own daylight saving gap would move by an hour. Days are walked by their dates: a day of 23 or 25 hours is one day, and a day whose midnight a change of daylight saving time skips (America/Santiago) starts where the gap ends. A rental occupies `[start, end)`: returning exactly when a new season begins never incurs that season's price. Seasonal end dates are inclusive calendar dates.

Evaluate each applicable seasonal grid for the **full rental duration**, using the product's strict or progressive mode. Allocate that result in proportion to the elapsed time covered by the season. The base grid applies outside configured seasons. This preserves the minimum and the duration tiers across season boundaries, instead of restarting them for every segment.

For a 24-hour rental with 12 hours at 25 EUR/day and 12 hours at 40 EUR/day, the total is 32.50 EUR. For a shorter rental the single minimum is shared between the seasons. In strict mode, the full rental is rounded before its price is allocated. A seven-day rental remains eligible for each seasonal grid's seven-day rate even if the seasons change during the week.

Amounts are allocated with cumulative cent rounding so the displayed seasonal amounts add up to the total. The deposit is applied once, after allocation. Proration creates no discount; discounted duration rates retain their savings against the corresponding seasonal base rates. The storefront, cart, checkout and reservation creation use the same shared engine.

## Unbilled evening pickup

A store may leave the pickup day of an evening pickup unbilled (`StoreSettings.pickupDayUnbilled`: `{ enabled, cutoffTime }`, off by default). The decision is frozen on the reservation (`reservations.pickup_day_unbilled`): the online store applies the rule to a pickup at or after the cutoff, store time; the dashboard, the API and MCP send their own choice or fall back to the rule; marketplace bookings never apply it, whether the marketplace made them (`source`) or its visitor booked on the storefront it links to (`salesChannel`), and neither the dashboard nor the API turns it on for one (`isMarketplaceBooking`). A store's later change of the rule, a customer's date change and an extension keep the stored value. Only the store's edit changes it.

`resolveBilledWindow` gives the billed window when all four conditions hold: the flag is true, the return date is after the pickup date, the product is priced by `duration`, and its base period is at least a day (`basePeriodMinutes >= 1440`, or, without a base period, the legacy `day`/`week` modes). A line that does not state its kind and its period is not eligible. The window runs from 00:00 on the day after pickup to 00:00 on the day after return, store time. It is priced as that many calendar days of 24 hours each, a daylight saving day included, so Friday 17:00 to Sunday 18:00 at 20 EUR a day costs 40 EUR in both `exact` and `ceil_day`. Seasonal grids are allocated by each season's share of the billed days. A return on the pickup day, and hourly, half-day or fixed-price lines, keep the physical period; turning the flag on or off in an edit, the dates unchanged, leaves those lines at their stored price (`editedLineWindowChanged`). Only the price changes: availability, the calendar, the planning, preparation, the turnover buffer, rental length rules, advance notice, opening hours, insurance, delivery and deposits all read the physical period.

## Late fees

A store may charge a late return (`StoreSettings.lateFees`: `{ method, amount, graceMinutes, cap }`, null by default). The rule is frozen on the reservation (`reservations.late_fee_rule`); marketplace bookings keep none. The fee is owed apart from the rental: it is in no total, no line and no tax figure of the reservation.

The charged time runs from the due date to the return less the grace period, so the grace is never charged, even once it is passed. Nothing is late while that end is not past the due date.

- `rental_rate`: what comes back together costs what extending it to the charged end costs, by the rates above: its price for the whole period less its price today, as an extension requested by the customer is priced. A line that reaches a cheaper tier takes off what the others add (40 to 60 EUR with 40 to 30 EUR costs 10 EUR), never below nothing, and the supplement is shared over the lines that cost more. When the catalogue no longer gives the price a line was booked at (a price typed by hand, a product changed or gone), the line counts for its agreed price, per minute, for the added time. A `fixed` line counts for nothing.
- `fixed_per_day`: the whole return costs `amount` per day started between the due date and the charged end, in the time zone the reservation was priced in (`startedDaysBetween`: a day saved or lost by daylight saving is one day), less the days earlier returns of the reservation were already charged.

The reservation's late fees together never pass `cap`. Amounts include tax, at the late lines' own rates, and at the store's rate for an amount per day. A return seven days late or more only proposes its fee.
