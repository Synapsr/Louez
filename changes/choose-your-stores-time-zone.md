---
type: new
---

## Choose your store's time zone

In Settings > Company, a store in a country with several time zones now chooses its own, with the local time beside each one: Los Angeles rather than New York, or Réunion, Guadeloupe and the other overseas territories for a French store. The list can be searched by city, territory or time zone. A new store starts on the browser's time zone when its country has it, and can change it in the first step of the setup. An existing store that may be on the wrong one gets a discreet question on the home page.

Everything that depends on the time follows it: the online store's opening hours and advance notice, "today" and "late", the calendar and the planning, the downtimes, the promotions and promo codes, the statistics, the e-mails, text messages and reminders, the contracts and inspections, the calendar feeds and Google Calendar. Before a change is saved, the store sees what it does: the opening hours stay the same in local time, upcoming reservations keep their actual moment and show at the new local time, and the price of existing reservations does not change.

For an integration, `PATCH /settings/company` (MCP: `settings_update_company`) and `POST /stores` (MCP: `stores_create`) take `timezone`, and `GET /stores/timezones` (MCP: `stores_list_timezones`) lists those of a country. A time zone of another country is refused with `TIMEZONE_NOT_IN_COUNTRY`. The calendar and planning windows and the downtimes read a date sent without an offset in the store's time zone, where they read it in UTC or in the server's time zone before.

Self-hosting: the image applies two migrations at start-up. `0139` adds `reservations.pricing_timezone`, empty for every existing reservation. `0140` prepares the storefront traffic (`daily_stats`, `product_stats`) for days counted on the store's calendar instead of the server's:

- Each kept day is filed under its calendar date. Nothing changes for a server that ran in UTC, as the image does. A server in another zone filed its days at its own midnight, and the traffic page would have shown them a day off. For a server at UTC+13 or UTC+14, the oldest days stay one day early.
- The days whose page views are still kept (90 days) are counted again, on the store's calendar, by the first hourly run after the update. Older days keep the figures the server's day gave them: their page views are gone.
- The job runs at ten past each hour, whatever the store's time zone, and makes up the days a stopped server missed.
