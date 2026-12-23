# Adding a Payment Processor

A store connects a processor with its own key, and its customers pay on that processor's hosted page. One file and one line add a processor; everything else (recording a payment once, the abandoned bookings, the settings screen, the 13 languages) is shared. The decision behind it: [ADR 0007](../adr/0007-a-store-opens-its-payments-on-its-own-processor.md).

## What the processor must offer

- A **hosted payment page** Louez can open with one call: no card field ever shows in Louez.
- A way to **read that page** and say whether it is paid, over, or still open.
- A key the store creates itself.

Closing a page early, an event when it changes and a prefilled key form are welcome, never required.

## Steps

1. **Manifest**, in `packages/payments/src/manifests.ts`: its key, name, credential fields and their shape, the page where a key is made, the currencies its page charges and the countries whose businesses it accepts. Take the last two from its documentation, and link it.
2. **Processor**, in `packages/payments/src/processors/<key>.ts`: the four calls of `PaymentProcessor` (`contract.ts`), through `callProcessor` (`http.ts`), which sends once, follows no redirect and never writes a key in a message. Validate every answer with Zod.
3. **Register it** in `PAYMENT_PROCESSORS` (`src/index.ts`) and in `PROCESSOR_KEYS`.
4. **Tests**, in `<key>.test.ts`: give `describeProcessor` the answers your processor documents. The suite is the same for all. Add what is particular to yours.
5. **Texts**: `about.<key>` and `dialog.help.<key>` under `dashboard.settings.payments.processors`, in `apps/web/messages/*.json`.

Run `pnpm --filter @louez/payments test`, then a real payment, a cancelled one and an abandoned one with a test key.

## Rules

- `closed` means it can **never** be paid. When in doubt, answer `open`: Louez asks again. Calling a page over too early gives the booking away while the customer pays.
- Offer only the methods that answer while the customer waits. A bank transfer that takes days would hold the stock.
- Amounts are in minor units, as `currencyMinorFactor` counts them. Say what was **paid**, not what was asked.
- Throw a `ProcessorError`: `unauthorized` only when the key is the problem, since the store is then told to replace it.
- Take nothing for Louez: the commission is on the month-end invoice.

## Where the rest lives

| What                                     | Where                                                                                                              |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Which processor opens a store's payments | `packages/payments/src/collector.ts`                                                                               |
| The store's keys, encrypted              | table `store_payment_connections`, `apps/web/lib/payments/connections.ts`                                          |
| Opening and reading a page               | `apps/web/lib/payments/processor-checkout.ts`                                                                      |
| Events and the pass every minute         | `apps/web/app/api/webhooks/payments/[connectionId]/route.ts`, `apps/web/lib/payments/settle-processor-sessions.ts` |
| Connecting, choosing, disconnecting      | `packages/api/src/services/payment-processors.ts`                                                                  |
| The settings screen                      | `apps/web/app/(dashboard)/dashboard/settings/payments/`                                                            |

## Related

- [ADR 0007](../adr/0007-a-store-opens-its-payments-on-its-own-processor.md)
- [Reservation invariants](../domain/reservation-invariants.md)
- [Adding an integration](adding-an-integration.md), for anything that is not a payment
