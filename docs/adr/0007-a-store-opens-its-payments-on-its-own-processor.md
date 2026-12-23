# A Store May Open Its Payments on Its Own Processor, Connected With a Key

Louez took online payments through **Stripe Connect** only. Stripe opens no account in many countries Louez serves (India by invitation, Morocco, Argentina, Tunisia…), and a self-hosted instance needed a Connect platform of its own. A Store can now connect **another processor with its own key** (Mollie, PayPal, SumUp, Razorpay and others, and Stripe itself where the instance has no Connect platform), and choose which one opens its payments.

Decided by Téo and Loan, 2026-12-23.

## Decision

- **Stripe Connect stays the recommended, deep integration**: card holds, refunds from Louez, extensions paid online, the marketplace and the commission at source all stay on it. Another processor does one thing: it takes the customer's payment on its hosted page.
- **One processor opens a Store's payments at a time**: `stores.payment_processor`, null for Stripe Connect. `paymentCollectorOf` (`@louez/payments/collector`) is the only reader of that choice. A Store that chose a processor is never sent back to Stripe silently.
- **A payment is followed where it was opened**, whatever the Store chose since: its row names the processor (`payments.processor`) and the page (`checkout_session_id`, one column for every processor).
- **A processor is asked, never believed.** An event, or the customer's return, only makes Louez read the page with the Store's key. A page no one told Louez about is read every minute until it is known to be over.
- **What a customer agreed to is only taken for a booking that waits for it.** Some processors (PayPal) take the money when the store asks: Louez asks once, while the payment is pending. A page it stopped asking about can no longer be paid.
- **Every page ends**, closed by Louez or by the life it was opened with. A processor that offers neither is not added.
- **Louez takes nothing at source there.** The Store's commission is on its month-end invoice, at the same rate.
- **The money never goes through Louez**, and the key never leaves the server: encrypted at rest, shown by its last characters, absent from the API, the MCP server and the logs. Only a person signed in to the dashboard connects one.

## Considered Options

- **A Connect-like platform account at every processor.** Rejected: each has its own contract, review and fees, and most Stores would use none of them. It stays possible for one processor when its use justifies it: Mollie recommends OAuth over keys for third parties, and Mollie Connect takes a commission at source.
- **One table and one flow per processor.** Rejected: the hard part (a payment recorded once, a booking never paid twice, an abandoned checkout given back) is the same for all, and already written for Stripe.
- **Rewriting Stripe Connect behind the same contract.** Rejected for now: it would put holds, refunds and disputes at risk for no gain to a Store.
- **Loading a processor's code at runtime.** Rejected: it would see every secret of the instance. A processor is a file reviewed in this repository.

## Consequences

- What only Stripe Connect does is asked by `usesStripeConnect`, never by `stripeAccountId`: a Store on another processor is offered no card hold, and its storefront promises none.
- A payment made there is refunded on the processor's own dashboard, then recorded in Louez as a refund given by hand (invariant M8).
- A test key takes no real money while its payments confirm bookings: the settings say so as long as one is in use.
- A Store cannot disconnect a processor while a customer may still pay on one of its pages: without the key, that payment would never be seen.
- Changing `INTEGRATION_ENCRYPTION_KEY` makes every stored key unreadable: the settings then ask for a new one.
- This amends [ADR 0004](0004-effective-reservation-mode-degrades-without-stripe.md): Payment Mode needs a processor, not Stripe.
