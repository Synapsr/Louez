---
type: new
---

## Archive closed reservations to keep your daily list focused

A completed, cancelled, rejected or declined reservation can now be archived from its page. It leaves your daily reservations list, the calendar, the planning and the product timelines, and goes to the new Archive page (the archive button in the Reservations header). There you can search by reservation number or customer name and filter by the year the rental starts, on a computer as on a phone.

Archiving changes nothing else: the reservation keeps its status, amounts, payments, balance, deposit, refunds, documents and history, and stays in the customer's page, the exports, the invoices, the statistics and the API. Its contract downloads as it was stored. The reservation's page shows when it was archived, and Restore puts it back where it was.

A reservation cannot be archived while money about it is still open: a rental not fully paid, a payment request not paid, a deposit still held, a card authorization not settled or one the customer may still confirm, or a refund still in progress, including one made directly in Stripe. The Archive button then stays disabled and says why. While a reservation is archived, its money stays as it is: it cannot be sent a payment request, take a payment, a deposit or a card hold, be refunded, or have its payments deleted, and the customer's deposit link no longer opens. Restore it first. A refund made directly in Stripe is still recorded.

For an integration, `POST /reservations/{id}/archive` and `POST /reservations/{id}/restore` (MCP: `reservations_archive`, `reservations_restore`) archive and restore a reservation, and `GET /reservations` takes `archived` (`include` by default, `exclude` or `only`) and `year`. `GET /reservations/archive/years` (MCP: `reservations_list_archive_years`) gives the years the archive holds, and `GET /reservations/{id}` gives `archivedAt` and `archiveBlockers`. Archiving needs a key that can read payments. The calendar and the planning leave archived reservations out.

Self-hosting: the migration that adds the archive runs when the image starts.
