---
type: fixed
---

## Louez reconnects after its database restarts

On version 3.2.0, Louez could no longer log in to MySQL 8 once the database had restarted, and a new installation did not start, when the connection had no TLS. It logs in again.

Self-hosting: nothing to change. If your database is reached over a network you share with others, encrypt the connection by ending `DATABASE_URL` with `?ssl={"verifyIdentity":true}`, or `&ssl={"verifyIdentity":true}` when it already has options after a `?`. The database then needs a certificate your server trusts, made for the name in the address.
