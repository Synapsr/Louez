---
type: improved
---

## An evening pickup can leave the pickup day unbilled

In Settings > Reservations, "Unbilled evening pickup" lets a customer who picks up at or after a time you choose (16:00 by default) pay from the next day: a pickup on Friday at 17:00 returned on Sunday at 18:00 is billed 2 days, Saturday and Sunday. The rule is off by default. It counts calendar days in your store's time zone, applies your seasonal rates to the billed days, and only changes the price of products rented per day or longer: hourly, half-day and flat-rate products are billed as before, and a return on the pickup day is billed normally. The goods stay booked from the real pickup, so the stock, the calendar, the planning, the preparation, the turnover buffer, the rental length rules, the opening hours, the insurance, the delivery and the deposit do not change. The product page, the cart and the checkout show the billed days, and the reservation's page and its contract say which days were billed. A booking made through the marketplace, or on your storefront by a visitor it sent, is always billed from the pickup day.

Each reservation keeps the choice made when it was created: changing the rule later never changes the price of existing reservations, and a customer's date change or extension keeps it too, an extension billing only the added days. When you create or edit a reservation in the dashboard, a switch follows the rule and can turn it on or off for that reservation. For an integration, `POST /reservations` (MCP: `reservations_create`) and `POST /reservations/{id}` (MCP: `reservations_update`) take `pickupDayUnbilled`, `GET /reservations` and `GET /reservations/{id}` give `pickupDayUnbilled` and `billedPeriod`, and `PATCH /settings/reservation-rules` (MCP: `settings_update_reservation_rules`) sets the rule.

Self-hosting: migration `0138` adds `reservations.pickup_day_unbilled`, false for every existing reservation. The image applies it at start-up.
