---
type: improved
---

## The reservations table sorts by every column and shows the columns you choose

On a computer, the reservations table now sorts by number, customer, status, start, end, total or payment, each both ways, across every page. The start and the end have their own columns, each with the weekday, the date and the time in your store's time zone. The payment column says whether the rental is paid, partly paid or unpaid, deposits left out and refunds subtracted, with the deposit and the contract as small icons beside it, their detail on hover.

"View", above the table, shows or hides each column (the items are hidden at first) and moves them up or down, also with Alt + ↑ / ↓. Your choice is kept on your browser, for each store. "Reset to company default" brings back your company's columns, and a member who manages the settings can save their own as the company default. The cards view is unchanged, and phones and tablets keep the cards.

For an integration, `GET /reservations` (MCP: `reservations_list`) sorts by `number`, `customer`, `status`, `startDate`, `endDate`, `amount` and `paymentStatus`, by pages or by cursor, and gives each reservation's `paymentStatus`; the customer sort needs read access to customers. `GET /settings` (MCP: `settings_get`) gives the company's columns as `reservationList`, and `PATCH /settings/reservation-list` (MCP: `settings_update_reservation_list`) sets them.
