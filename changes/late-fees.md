---
type: new
---

## Charge late returns

In Settings > Reservations, "Late fees" sets what a late return costs, on top of the rental: the rental's own rate, so each late item costs what extending it until it is back would have cost, or an amount per day started for the whole reservation. A grace period (1 hour by default) is never charged, and an optional maximum limits what one reservation pays. It is off by default and applies to new reservations: those already created keep the rule they were booked with, and marketplace reservations never have late fees.

You decide on each return. A late reservation's page shows how late it is and what the return would cost now. The return dialog, complete or partial, from the reservation or the list, shows the amount before you confirm: keep it, correct it, or waive it with a reason. The amount you see is the one recorded, even if you take your time. Seven days after the due date, the amount is only proposed. Afterwards, the reservation's payments show what is left to pay, and you can change or waive it, send a payment link, record a payment, keep it from the deposit, or charge it to the card hold together with damages. Nothing is collected without you, and nothing goes below what the customer already paid: refund that payment first.

Late fees stay apart from the reservation's total. They have their own line on the invoice, at the tax rate of the late items, and count in what a reservation still owes, in the list, on the customer's page and before archiving. Reservation exports have a new last column, "Late Fees". Your customers read the rule before booking, in the checkout's summary, and in the contract's conditions.

For an integration, `PATCH /settings/reservation-rules` (MCP: `settings_update_reservation_rules`) takes `lateFees`; `GET /reservations/{id}` gives `lateFee`; `POST /reservations/{id}/status` and `POST /reservations/{id}/returns` take `lateFee` to correct or waive the fee, and a connection set to confirm is shown the fee before a return charges it; `PATCH /reservations/{id}/late-fee` (MCP: `reservations_update_late_fee`) changes it afterwards; and payments take the type `late_fee`.

Louez's commission rules do not change: a late fee paid online or recorded by hand is counted as an additional payment or a damage charge was before.

Self-hosting: migration `0144` adds the rule kept by each reservation and the new payment and activity types, and migration `0145` adds the table `reservation_late_fees`. The image applies them at start-up.
