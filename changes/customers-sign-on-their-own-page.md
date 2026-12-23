---
type: new
---

## Customers sign on their own page, and a signed PDF never changes

"Sign in store" on a reservation now opens a signing link: a QR code for the customer to scan on their phone, a link to copy, or "Open on this device" to hand over the device you are on, even one signed in to your dashboard. The page shows the contract (or a finished inspection report) and nothing else of your dashboard, in the language the customer picks among the 13 Louez speaks; the PDF follows that language. The link works once and for 15 minutes, can be revoked in one click, and the dialog follows it until the customer signs. Departure and return reports are signed the same way once the inspection is finished, from the inspection or the reservation's documents.

Each signature keeps the PDF the customer signed, as version 1, 2 and so on: downloading it again, editing or extending the reservation never changes it. If the terms change after the signature, the contract shows "Changed since signing" and the next link asks the customer to sign the new version; earlier versions stay downloadable from the reservation's documents. A customer whose document changed while they were reading it is asked to reload before signing.

For an integration, `POST /reservations/{id}/signing-links` (MCP: `reservations_create_signing_link`), `GET` and `DELETE /reservations/{id}/signing-links/{linkId}` (`reservations_get_signing_link`, `reservations_revoke_signing_link`) and `GET /reservations/{id}/signed-documents/{documentId}` (`reservations_get_signed_document`) create, follow and revoke a link and read a signed version; `GET /reservations/{id}` (`reservations_get`) gives `contract` and `signedDocuments`. Neither the API nor an agent ever signs for the customer. A signature refused because the document changed answers `DOCUMENT_STALE`.

Self-hosting: migration `0139` adds the `signing_links` table, the signed versions' columns of `documents` and `reservations.signed_terms_hash`. The image applies it at start-up; contracts signed before keep their signature and are frozen as version 1 the next time they are read.
