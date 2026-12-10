---
type: new
---

## Print a preparation sheet for each reservation

The menu of a reservation's page now opens its preparation sheet, in place of printing the page itself: a page made for paper, in a new tab, with its own Print button. It gives the handover and return times in your store's time zone and where they take place, the customer and their details, each item with its options and quantity, the units assigned and how many are still to assign, the accessories that go with it and the required ones the reservation lacks, what was recorded for each rented unit, and your team's notes apart from the customer's. A box next to each item lets your team tick it once it is ready. Fields you flag as sensitive, such as an identity document's number, are never on the sheet.

The same sheet is in the API (`GET /api/v1/reservations/{id}/preparation-sheet`) and for connected assistants (`reservations_get_preparation_sheet`), with the link to its printable page. A key that cannot read customers gets it without the customer's details, the addresses and the notes.
