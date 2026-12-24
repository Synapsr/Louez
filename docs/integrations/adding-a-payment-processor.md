# Adding a Payment Processor

A store connects a processor with its own key, and its customers pay on that processor's hosted page. A processor is a manifest, its calls and its tests; everything else (recording a payment once, the abandoned bookings, the settings screens, the 13 languages) is shared. The decision behind it: [ADR 0007](../adr/0007-a-store-opens-its-payments-on-its-own-processor.md).

## What the processor must offer

- A **hosted payment page** Louez can open with one call: no card field ever shows in Louez.
- A way to **read that page** and say whether it is paid, over, or still open.
- An **end to every page**: a call that closes it, or a life Louez sets when it opens it. Without one, an abandoned booking would hold its stock, or be paid once given away. Paystack and Flutterwave are missing for this reason.
- A key the store creates itself.
- A **way to leave a deposit**, whatever it is: say it in the manifest's `deposit`. `hold` when the hosted page can only authorise the amount and a call then takes part of it or releases it; `imprint` when the card is only registered, and a call charges it later; `refund` when a call refunds part of a payment and another lists its refunds; `by_hand` otherwise.

An event when a page changes and a prefilled key form are welcome, never required.

## Steps

Everything is in `packages/payments/src`, under the processor's key.

1. **Manifest**, `processors/<key>.manifest.ts`: its name, what customers pay with, the fields of its key in the processor's own words, where the key is made, the currencies its page charges and the countries whose businesses it accepts. Take the last two from its documentation, and link it. Leave `beta: true` until a real payment went through.
2. **Calls**, `processors/<key>.ts`: the four calls of `PaymentProcessor` (`contract.ts`), through `callProcessor` (`http.ts`), which sends once, follows no redirect and never writes a key in a message. Validate every answer with Zod. Where the customer agrees first and the store then takes the money (PayPal), add `takePayment`.
3. **The deposit**, in the same file: `holds` for a `hold`, `refunds` for a `refund`, nothing for `by_hand`. Each call that moves money is sent once and never retried; Louez then reads what the processor says of it. An `imprint` is a `holds` too: answer `collecting` while the card is being charged, then `captured` with what it really paid.
   A service that takes deposits only sets `depositOnly: true`: it is offered for deposits, never for payments. Set `asksProof: true` when it wants a photo or a PDF of what the store charges for.
4. **Tests**, `processors/<key>.test.ts`: give `describeProcessor` the answers your processor documents. The suite is the same for all. Add what is particular to yours.
5. **Register it** in `manifests.ts` and `index.ts`.
6. **Its mark**, a full square, in `apps/web/public/payment-processors/<key>.svg`.

There is no text to translate: the screens are written from the manifest.

Run `pnpm --filter @louez/payments test`, then a real payment, a cancelled one and an abandoned one with a test key, and a deposit taken in part and one given back.

## Rules

- A page opened with `hold` never answers `paid` for an amount that is only blocked: that is `held`.
- `closed` means it can **never** be paid. When in doubt, answer `open`: Louez asks again. Calling a page over too early gives the booking away while the customer pays.
- Offer only the methods that answer while the customer waits. A bank transfer that takes days would hold the stock.
- Amounts are in minor units: `toDecimal` and `fromDecimal` (`amounts.ts`) write and read them. A currency the processor only charges in whole units goes in `wholeUnits`. Say what was **paid**, not what was asked.
- Throw a `ProcessorError`: `unauthorized` only when the key is the problem, since the store is then told to replace it. `refused` when it understood and said no: a page refused is noted, and the settings send the store to its account there (`pageRefused`).
- Take nothing for Louez: the commission is on the month-end invoice.

## Where the rest lives

| What                                         | Where                                                                                                              |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Which processor takes payments, and deposits | `packages/payments/src/collector.ts`                                                                               |
| The store's keys, encrypted                  | table `store_payment_connections`, `apps/web/lib/payments/connections.ts`                                          |
| Opening and reading a page                   | `apps/web/lib/payments/processor-checkout.ts`, `read-page.ts`                                                      |
| Events and the pass every minute             | `apps/web/app/api/webhooks/payments/[connectionId]/route.ts`, `apps/web/lib/payments/settle-processor-sessions.ts` |
| The deposits: the page, the hold, the refund | `apps/web/lib/payments/deposit-page.ts`, `deposit-hold.ts`, `deposit-refund.ts`, `settle-processor-deposits.ts`    |
| Connecting, choosing, disconnecting          | `packages/api/src/services/payment-processors.ts`                                                                  |
| The settings screens                         | `apps/web/app/(dashboard)/dashboard/settings/payments/`                                                            |

## Related

- [ADR 0007](../adr/0007-a-store-opens-its-payments-on-its-own-processor.md)
- [Reservation invariants](../domain/reservation-invariants.md)
- [Adding an integration](adding-an-integration.md), for anything that is not a payment
