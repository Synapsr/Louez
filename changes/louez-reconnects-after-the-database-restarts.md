---
type: fixed
---

## Louez reconnects after its database restarts

On version 3.2.0, Louez could no longer log in to MySQL 8 once the database had restarted, and a new installation did not start, when the connection had no TLS. It logs in again.

Self-hosting: nothing to change. If your database is reached over a network you share with others, add `ssl={}` to `DATABASE_URL` (`mysql://…/louez?ssl={}`): the connection is then encrypted, and the server's certificate is checked.
