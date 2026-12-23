---
type: new
---

## Choose your store's time zone

In Settings > Company, a store in a country with several time zones now chooses its own, with the local time beside each one: Los Angeles rather than New York, or Réunion, Guadeloupe and the other overseas territories for a French store. A new store starts on the browser's time zone when its country has it, and can change it in the first step of the setup. An existing store that may be on the wrong one gets a discreet question on the home page.

Everything that depends on the time follows it: the online store's opening hours and advance notice, "today" and "late", the calendar and the planning, the statistics, the e-mails, text messages and reminders, the contracts and inspections, the calendar feeds and Google Calendar. Before a change is saved, the store sees what it does: the opening hours stay the same in local time, upcoming reservations keep their actual moment and show at the new local time, and the price of existing reservations does not change.

For an integration, `PATCH /settings/company` (MCP: `settings_update_company`) and `POST /stores` (MCP: `stores_create`) take `timezone`, and `GET /stores/timezones` (MCP: `stores_list_timezones`) lists those of a country. A time zone of another country is refused with `TIMEZONE_NOT_IN_COUNTRY`. The calendar and planning windows and the downtimes read a date sent without an offset in the store's time zone, where they read it in UTC or in the server's time zone before.

Self-hosting: migration `0139` adds `reservations.pricing_timezone`, empty for every existing reservation. The image applies it at start-up. Storefront traffic is now counted by the store's own day, at 3:00 on its clock, instead of the server's day at 2:00 UTC.
