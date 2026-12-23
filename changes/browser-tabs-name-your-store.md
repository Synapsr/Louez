---
type: added
---

## Browser tabs name your store

Inside the dashboard and the online store editor, browser tabs now carry your store's name, such as `Reservations | Example Rentals`, instead of `Louez.io`, so you can tell your tabs apart. Pages you open before choosing a store, such as sign-in, keep the instance's name.

Self-hosting: set `LOUEZ_INSTANCE_NAME` on a single-company instance to use your own name instead of `Louez.io` in browser titles, and instead of `Louez` for the installed app (its manifest and its Apple home-screen title). It is read when the server runs, so the prebuilt image needs no rebuild. Without it, nothing changes.
