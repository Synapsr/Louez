---
type: new
---

## Know when a deposit is not given back in time

Under Settings → Reservation rules, you can now set how many days you take to give a deposit back once a rental is returned. It stays off until you turn it on. A returned reservation then shows where its deposit stands: what you collected in cash, by transfer or from a card hold you captured, what you kept for damages, what you already gave back, and what is left to give back and by when. Past that date, the deposit shows under "To check" with the amount still owed. A card hold you captured is money to give back too, unless you record the damages it covers or refund it; one you never captured is no money to give back, so it never shows there. The days are counted on your store's calendar, in its time zone.

Louez never refunds anyone or records a return by itself: once you have given the deposit back, record it on the reservation. A deposit return you record can now give back money captured from a card hold, and a capture refunded through Stripe no longer stops you from recording the return of a deposit you took in cash. Your assistant and your scripts read the same follow-up: `payments_list_overdue_deposit_returns` and `GET /payments/deposit-returns/overdue` list the overdue deposits, `reservations_get` shows each reservation's, and the inbox gives them as `deposit_return_overdue`. Turning the deadline off hides the follow-up and its alerts; nothing is deleted.

Self-hosting: the update adds one column to the stores table (migration 0127), applied at start-up.
