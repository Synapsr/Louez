# Store listing captures

Real screens of the Louez app for the App Store and Google Play listings, in
13 languages, with demo data. The pipeline:

- runs the real dashboard locally: a MySQL container of its own and the web
  dev server, its clock set to 9:41 on each store's day;
- seeds one bike-rental store per locale (`data/<locale>.json`, after the
  demo data spec `copy/demo-data.md` of the store assets);
- loads each screen in headless Chrome as the app's WebView sees it (the app's
  User-Agent, its injected bridge script, its insets);
- draws the phone's native chrome over the page (status bar, tab bar, Create
  sheet, push banner) and saves the screen at store resolution.

The images are raw phone screens, without frames or captions:

```
~/Documents/Louez-store-assets/captures/<platform>/<locale>/<NN>-<screen>.png
```

| Platform            | Viewport     | Scale | File        |
| ------------------- | ------------ | ----- | ----------- |
| `ios` (iPhone 6.9") | 440 × 956 pt | 3     | 1320 × 2868 |
| `android` (Pixel)   | 412 × 915 dp | 2.625 | 1080 × 2400 |

Nothing here touches app.louez.io or app.louez.app: the stores, accounts and
customers exist only in the local database. The owners sign in as
`store-owner-<locale>@louez-captures.test`; the customers' addresses are
`@example.com`, the phone numbers fiction ranges.

## Running it

Requirements: Docker, Google Chrome at `/usr/bin/google-chrome` (or
`LOUEZ_STORE_CHROME`), the repository's `pnpm install`, and network access the
first time (product photos and Roboto are then cached). Everything runs from
the repository root.

All steps at once:

```sh
node apps/mobile/store/run.mjs            # every locale, both platforms
node apps/mobile/store/run.mjs --locale=fr --platform=ios --screen=01-home
```

One step at a time:

| Step                                       | Command                                                                                                                                           |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Database: start (create, migrate)       | `node apps/mobile/store/infra.mjs up`                                                                                                             |
| 2. Dev server: start                       | `node apps/mobile/store/server.mjs start`                                                                                                         |
| 3. Demo stores                             | `(cd apps/web && pnpm exec tsx ../mobile/store/seed.mjs [--locale=fr,de])`                                                                        |
| 4. Captures                                | `(cd apps/web && pnpm exec tsx ../mobile/store/capture.mjs [--locale=fr] [--platform=ios] [--screen=01-home,03-request] [--no-dark] [--missing])` |
| 5. Dev server: stop                        | `node apps/mobile/store/server.mjs stop`                                                                                                          |
| 6. Database: stop, or remove with its data | `node apps/mobile/store/infra.mjs down` / `reset`                                                                                                 |

Every step can run again. `infra up` leaves a running database alone and
applies new migrations; the seeder deletes a locale's store, owner and
everything under them before writing it again, with a fixed random seed (the
same data each time); the captures overwrite their files.

A screen that fails (a slow page on a loaded machine) is tried once more,
then listed at the end of the run, which exits with an error. `--missing`
takes only the screens whose file is not there yet: run the capture again
with it to fill the gaps.

The seeder and the capture run under `tsx` from `apps/web` because they load
TypeScript sources: the database package, the app's tab bar layout, theme,
messages and bridge script, the web's push payload builder.

This machine runs out of memory easily: keep it to the dev server and one
headless Chrome (the capture uses a single browser and takes the screens one
after another). Don't run an Android emulator or the web test suite alongside.

`LOUEZ_STORE_DEBUG=1` logs the page navigations during a capture and the
season's booked and refused bookings while seeding.

### Settings

From the environment only (nothing is read from `apps/web/.env*`):

| Variable                                          | Default                                                                      |
| ------------------------------------------------- | ---------------------------------------------------------------------------- |
| `LOUEZ_STORE_ASSETS_DIR`                          | `~/Documents/Louez-store-assets` (captures in `captures/`)                   |
| `LOUEZ_STORE_CACHE_DIR`                           | `~/.cache/louez-store-captures` (manifest, clock, server log, photos, fonts) |
| `LOUEZ_STORE_DB_CONTAINER`, `LOUEZ_STORE_DB_PORT` | `louez-store-captures-db`, `3397`                                            |
| `LOUEZ_STORE_WEB_PORT`                            | `3871`                                                                       |
| `LOUEZ_STORE_CHROME`                              | `/usr/bin/google-chrome`                                                     |

## The screens

Each is captured in light mode; those marked dark also in dark mode
(`<NN>-<screen>-dark.png`).

| File                        | Screen                                                                | Dark |
| --------------------------- | --------------------------------------------------------------------- | ---- |
| `01-home`                   | Home, at the top                                                      | ✓    |
| `01b-home-requests`         | Home scrolled to the pending requests, with today's agenda under them | ✓    |
| `02-reservations`           | Reservations list, "Pending" filter, #1053 first                      |      |
| `03-request`                | Pending request #1053: money block and its e-bikes, the action bar    | ✓    |
| `04-reservation`            | Ongoing reservation #1042: money block, deposit card hold             |      |
| `04b-reservation-documents` | #1042 scrolled to its documents: contract signed, invoice, history    |      |
| `05-planning`               | Reservations › Calendar, this week (reads better than the grid)       | ✓    |
| `05b-timeline`              | Reservations › Planning, the grid of units                            |      |
| `06-customers`              | Customers list, most reservations first (the regulars)                |      |
| `07-customer`               | C1's record                                                           |      |
| `07b-customer-history`      | C1's record scrolled to the note and the reservation history          |      |
| `08-create`                 | The Create sheet over Home                                            |      |
| `09-push`                   | The new-booking push over the pending list                            |      |
| `09b-push-home`             | The same push over Home                                               |      |
| `10-storefront`             | The store's public page, in Safari or Chrome                          |      |
| `11-menu`                   | Menu tab                                                              |      |
| `12-inspection`             | #1044's departure inspection: the e-MTB's photos, the signature       | ✓    |

`capture.mjs` › `SCREENS` lists them: a path, the tab it belongs to, an
optional overlay (Create sheet, push) or scroll target.

## The demo data

- `data/catalog.mjs`: the products (units, photos, deposits), the prices per
  currency, the story's reservations (#1053, #1042, today's agenda…) and C1's
  past rentals. Shared by every locale.
- `data/<locale>.json`: the store (name, slug, address, timezone, currency,
  its day), the owner, the twelve story customers, the name and address pools
  for the rest of the season, the notes, and product names where they differ
  from `apps/web/messages/landing-demos/<locale>.json` (only pt, whose store
  is Brazilian). Names written family name first (ja, ko, zh) are stored as a
  customer fills in the form: given name in `firstName`, family name in
  `lastName`.
- `seed.mjs` builds the season around the store's day: about 80 days behind it
  and 44 ahead, busier on weekends, each booking made some days before it
  starts (those not booked yet by 9:41 don't exist); a customer whose bikes are
  out takes another one. #1042 and #1044 have their departure inspections,
  signed on the phone; #1044's photos are close-ups cut from the integrated
  demo's unbranded e-MTB (`apps/web/public/demo/velo`), as are every
  product's photos. It writes `manifest.json` in the cache (store ids,
  the request's and the reservation's ids, the push text from the server's
  own `buildAdminNativePushPayload`) and logs the month's figures as Home will
  show them.

Each store's day is late enough in its month for Home's "This month" to
mean something (month to date, against the same days of the month before),
and a Saturday in its season:

| Locale                     | Day              | Note                                         |
| -------------------------- | ---------------- | -------------------------------------------- |
| fr, de, es, it, nl, pl, ru | Sat 19 June 2027 |                                              |
| en (Bend, Oregon)          | Sat 31 July 2027 | peak summer                                  |
| id (Ubud, Bali)            | Sat 17 July 2027 | school holidays                              |
| pt (Florianópolis)         | Sat 13 Feb 2027  | the Saturday after Carnaval, summer          |
| ja, ko, zh                 | Sat 22 May 2027  | after Golden Week / May Day, before the rain |

The ru store is in Jūrmala, Latvia: the euro (Louez has no rouble) and a
Russian-speaking public.

To change a store, edit its JSON and run the seeder for that locale.

## The native chrome

The dashboard is the web page the app shows; around it, `chrome/chrome.mjs`
redraws in HTML and CSS what the app and the system draw natively.

From the app's own code, loaded as is: the tab bar's geometry
(`src/tab-bar-layout.ts`: island size, padding, notch, create disc, slot
widths, active pill, badge text, the WebView's bottom inset), the colours of
`src/theme.ts`, the tab labels and Create sheet strings of
`src/i18n/dashboard-messages.ts`, the Nucleo tab icons the app generates and
the Lucide icons of `src/components/lucide-icons.ts`, the scrim of
`tab-bar-scrim.tsx`, the sheet's paddings and rows of `create-sheet.tsx`.

Modelled on the systems (no SDK draws them here):

- iOS 26: status bar (9:41, full signal, Wi-Fi and battery, the Dynamic
  Island), the tab bar's Liquid Glass (capsule and ring melted into one shape,
  backdrop blur and saturation, rim light, soft shadow), the floating form
  sheet, the notification banner, Safari's floating address bar.
- Android 15: status bar, gesture handle, the opaque island with its hairline
  (what the app draws without Liquid Glass), the modal bottom sheet, the
  heads-up notification, Chrome's top bar.

Known differences from a device:

- Fonts: Inter stands in for SF Pro in the iOS chrome, Roboto (Google Fonts)
  for Android's; the dashboard itself uses its own fonts as in the app.
- Liquid Glass is approximated: no lensing or refraction at the edges, a
  uniform blur.
- The Dynamic Island is drawn; a screenshot taken on an iPhone does not show it.
- Push banners and sheets are drawn over the page: the app's real banner and
  sheet would be captured on a device.
