---
type: new
---

## Record items returned before the rest

When a customer brings back part of an ongoing rental early, record it from the reservation's page with "Partial return": choose the units that came back one by one, and a quantity for the rest of each line, several lines at once. What came back is available again for other bookings from that moment, plus your turnover buffer; what is still out stays booked until the end. A unit that comes back damaged can go into maintenance at once. The rental price, the totals and the security deposit do not change, and "Mark returned" still closes the reservation as before.

Each line shows what came back and what is still out, with every return and its time. A return recorded by mistake can be cancelled while the rental is ongoing; if the stock it freed has been booked since, you are told, and can keep it booked over your stock on purpose. Moving the end of a reservation, or extending it, now checks only what is still out.

Your customer gets one email per return, listing what came back and what is still out, with the reminder that the price does not change and that the deposit stays held until everything is back. Untick "Notify customer by email" in the dialog to send nothing that time, or turn the "Partial return" email off in Settings > Notifications. Cancelling a return sends nothing. Assistants and the API record, list and cancel returns with the same rules (`POST /reservations/{id}/returns`, `GET /reservations/{id}/returns`, `POST /reservations/{id}/returns/{returnId}/cancel`).

Self-hosting: migration 0125 adds the `reservation_item_returns` and `reservation_item_return_units` tables and new history entry types. The image applies it at start-up.
