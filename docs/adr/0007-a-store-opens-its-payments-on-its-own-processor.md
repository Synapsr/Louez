# A Store May Open Its Payments on Its Own Processor, Connected With a Key

Louez took online payments through **Stripe Connect** only. Stripe opens no account in many countries Louez serves (India by invitation, Morocco, Argentina, Tunisia…), and a self-hosted instance needed a Connect platform of its own. A Store can now connect **another processor with its own key** (Mollie, PayPal, SumUp, Razorpay and others, and Stripe itself where the instance has no Connect platform), and choose which one opens its payments.

Decided by Téo and Loan, 2026-12-23. Deposits on a processor of their own: Téo, 2026-12-24.

## Decision

- **Stripe Connect stays the recommended, deep integration**: a deposit held on the saved card without the customer, refunds of a rental from Louez, extensions paid online, the marketplace and the commission at source all stay on it. Another processor does two things, both on its hosted page: it takes the customer's payment, and their deposit.
- **A deposit is held where the processor can, else paid and given back** (`ProcessorManifest.deposit`). `hold`: the customer's card blocks it and nothing is debited; the store takes part of it or releases it. `imprint`: the card is registered and nothing is blocked nor debited; the store may charge what it keeps later, and learns then whether the card paid. `refund`: the customer pays it, and Louez asks the processor for the refund. `by_hand`: the same, where the processor has no call for a refund: the store makes it there and records it. The customer is told which one before they leave it, and the store before it connects the processor.
- **One processor opens a Store's payments at a time**: `stores.payment_processor`, null for Stripe Connect. `paymentCollectorOf` (`@louez/payments/collector`) is the only reader of that choice. A Store that chose a processor is never sent back to Stripe silently.
- **Deposits may go to another processor than payments**: `stores.deposit_processor`, null for the one that opens the payments. `depositCollectorOf` is its only reader. It is how a Store on Stripe Connect, on a processor that holds nothing, or on none at all, takes a deposit without debiting the customer. A service that takes deposits only (Swikly, `depositOnly`) is offered there and never for payments.
- **A Store is only offered what serves it**: a service that takes businesses of its country and charges its currency (`offered-services.ts`). The sign-up, the home and the settings all read it, so Louez's Stripe is recommended where it opens accounts and absent elsewhere, where the most local service takes its place. The sign-up takes the recommended one without asking: most owners know none of them. Where nothing serves the Store, it takes requests and nothing asks it for online payments.
- **A payment is followed where it was opened**, whatever the Store chose since: its row names the processor (`payments.processor`) and the page (`checkout_session_id`, one column for every processor).
- **A processor is asked, never believed.** An event, or the customer's return, only makes Louez read the page with the Store's key. A page no one told Louez about is read every minute until it is known to be over.
- **What a customer agreed to is only taken for a booking that waits for it.** Some processors (PayPal) take the money when the store asks: Louez asks once, while the payment is pending. A page it stopped asking about can no longer be paid.
- **Every page ends**, closed by Louez or by the life it was opened with. A processor that offers neither is not added.
- **Louez takes nothing at source there.** The Store's commission is on its month-end invoice, at the same rate.
- **The money never goes through Louez**, and the key never leaves the server: encrypted at rest, shown by its last characters, absent from the API, the MCP server and the logs. Only a person signed in to the dashboard connects one.

## Considered Options

- **A Connect-like platform account at every processor.** Rejected: each has its own contract, review and fees, and most Stores would use none of them. It stays possible for one processor when its use justifies it: Mollie recommends OAuth over keys for third parties, and Mollie Connect takes a commission at source.
- **One table and one flow per processor.** Rejected: the hard part (a payment recorded once, a booking never paid twice, an abandoned checkout given back) is the same for all, and already written for Stripe.
- **One deposit service for every Store, whatever its processor.** Rejected: none serves more than a region, and a payment orchestrator (Hyperswitch, Spreedly) still needs an account at a processor that can hold. Swikly, for Europe, is one choice among the others, connected with the Store's own key.
- **Rewriting Stripe Connect behind the same contract.** Rejected for now: it would put holds, refunds and disputes at risk for no gain to a Store.
- **Loading a processor's code at runtime.** Rejected: it would see every secret of the instance. A processor is a file reviewed in this repository.

## Consequences

- What only Stripe Connect does is asked by `usesStripeConnect`, never by `stripeAccountId`. How a deposit is left is asked by `onlineDepositOf`: a storefront promises a hold only where one is made.
- A rental paid there is refunded on the processor's own dashboard, then recorded in Louez as a refund given by hand (invariant M8). A deposit goes back from Louez (invariant M11).
- A processor keeps its fees on a deposit paid then given back: the settings say so. A hold costs nothing when it is released.
- No processor of this list serves a Store whose country or currency none of them takes (Morocco, Kenya, Pakistan, South Africa…): its deposit is taken at the pickup, by hand.
- An `imprint` promises less than a `hold`: the card may refuse when the store charges it. The settings and the customer's page say that nothing is blocked. What the store keeps is asked with a reason and a proof, and may come in several times or in part: the capture stays `pending` until the processor says what it got (invariant M11).
- Disconnecting a processor clears both choices when they name it.
- A test key takes no real money while its payments confirm bookings: the settings say so as long as one is in use.
- A good key does not mean an account in order: a processor may refuse to open a page, as Swikly does once its free requests are used. The customer is sent to the Store, and the settings say so until a page opens again.
- A Store cannot disconnect a processor while a customer may still pay on one of its pages, or while a deposit is held or on its way back there: without the key, neither would be seen again.
- Changing `INTEGRATION_ENCRYPTION_KEY` makes every stored key unreadable: the settings then ask for a new one.
- This amends [ADR 0004](0004-effective-reservation-mode-degrades-without-stripe.md): Payment Mode needs a processor, not Stripe.
