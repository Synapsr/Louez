---
type: new
---

## Set a delivery fee by hand, or offer it

When you create or edit a reservation or a quote, the pencil on "Total delivery fee" sets the amount you want, or offers the delivery in one click. It comes before your rate per kilometer or mile, your minimum per trip, your free distance and your free delivery amount, and it stays the same when the dates, the products or an address change. "Edited" marks it for you, with the amount your rates would give, and "Back to automatic calculation" returns to them. A quote accepted keeps the amount you set. If nothing goes to an address any more, the fee goes with the delivery.

Your customers see the amount, or that delivery is free, never that you set it by hand. A free delivery now has its own line on their reservation, the quote, the contract and the emails.

When you accept an address beyond your maximum distance, its price follows your rates, and you change it the same way, on the total.

For an integration, `PATCH /reservations/{id}/delivery-fee` (MCP: `reservations_update_delivery_fee`, CLI: `reservations update-delivery-fee`) takes `amount`, or `null` to go back to your rates, and `GET /reservations` and `GET /reservations/{id}` give `deliveryFee` and `deliveryFeeManual`.

Self-hosting: migration `0143` adds `reservations.delivery_fee_manual`, false for every existing reservation. The image applies it at start-up.
