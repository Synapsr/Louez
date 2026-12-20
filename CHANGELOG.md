# Changelog

> 🇬🇧 **English** | [🇫🇷 Français](#changelog-fr)

All notable changes to Louez are documented here.

---

## [Unreleased]

---

## [3.0.0] - December 20, 2026

### 🎨 Louez V3: a new look

Louez 3.0 redraws the whole product: the dashboard, the online store and the emails, on a computer and on a phone, in light and dark mode. Your reservations, products, customers and settings stay as they are: only the way they are shown changes, and a few things have moved.

- **A calmer dashboard** — Main buttons are black, the menu sits on light grey and pages on white, and colour is kept for what needs your attention. Statuses read as a grey pill with a coloured dot. Lists and tables all work the same way, empty pages show what will fill them, a page that cannot load says so and offers to try again, and Louez warns you before you leave unsaved changes.
- **A home that reads your day** — A week calendar opens on today's agenda in time order. Pickups and returns from earlier days that were never recorded are gathered in one strip, and pending requests are sorted by urgency. To create something, use **New reservation** at the top of the screen: its menu also offers a new product, a new customer and **Share my store**.
- **Products and reservations, rethought** — A product is created on one page, from a template if you like, and edited in place in its tabs. A new reservation reads When, What, For whom, with quick durations. Tulip insurance can cover only some items of a reservation.
- **On your phone** — A bar at the bottom of the screen holds Home, Reservations, Customers and Menu, with a "+" button to create.
- **Your online store and your emails** — The store keeps your colours, with readable buttons and a search that works on small screens. The emails your customers receive look like your store, name where each pickup and return happens, and come with a plain-text version.
- **Easier to read for everyone** — Higher-contrast text, easier-to-see checkboxes and switches, better keyboard navigation and screen reader labels, following the web accessibility guidelines (WCAG).
- **A tour of what changed** — On their first visit after the update, existing accounts see a three-step illustrated presentation of the new Louez and where to find help. The What's new page explains what moved, page by page.

### 🐳 Self-Hosting

- **3 database migrations applied automatically at startup** — From `0128_documents_reservation_idx` through `0130_store_extra_features`: `0128` adds an index on `documents.reservation_id`, `0129` adds a nullable `reservation_items.tulip_insured` column (empty on existing lines, which keep following the reservation's insurance choice), and `0130` creates an empty `store_extra_features` table used by Louez Cloud. The Docker image applies them when it starts; `docker compose pull && docker compose up -d` upgrades the bundled stack. Nothing to run by hand.

- **A new major image tag** — The images are published as `3.0.0`, `3.0`, `3` and `latest`. If you pin `LOUEZ_IMAGE_TAG` to `2` or `2.4`, set it to `3` (or remove it to follow `latest`) to get this release.

- **No environment variable to add, rename or remove** — `.env.example`, `docker-compose.yml` and the environment schemas are unchanged. The emails Louez sends to store owners now show the Louez icon, served from `NEXT_PUBLIC_APP_URL` (already set by the bundled Compose file); without it, their header shows the name alone.

- **Every feature stays unlocked** — Without `LOUEZ_BILLING=cloud`, every store runs on the self-hosted plan: every feature, no product, customer, reservation, team, SMS or AI credit limit set by Louez, no upgrade prompt, and the billing pages stay unavailable. The Louez Cloud plan changes below do not apply to your instance.

- **Same base images, same Node version** — Base images and the Node version are unchanged. The theme of the new look ships prebuilt in the image (`apps/web/graphical/generated/`); its editor only loads under `next dev`, never in a production build. Building from source, the Dockerfiles now also copy the editor's package kept in the repository (`apps/web/graphical/packages/editor-1.0.4.tgz`) and its patch (`patches/`), which pnpm needs for the frozen install.

- **The demo runs in the browser** — `/demo` and `/demo/<trade>` now simulate a rental in the visitor's browser without creating a store, and the `/api/demo/start`, `/api/demo/warm` and `/api/demo/event` routes are removed. Demo accounts left by an earlier version are still cleaned up when they expire.

- **The V3 presentation needs no setting** — Accounts created before December 20, 2026, 17:00 (Paris time) see it once on their first visit to the dashboard; accounts created after go straight to the dashboard.

### 🤖 API & Agents

- **`reservations_list` with `period=today` returns the whole day** — Without `operation`, it now lists what starts or ends today, plus what was picked up or returned today, on the store's clock (it used to return today's departures only, on the server's clock). Send `operation=departure` to keep the departures alone.
- **`period=overdue` on `reservations_list`** — Lists what previous days left over: a hand-over never recorded (confirmed, its start before today) or a return never recorded (ongoing, its end before today). `operation` keeps one of the two.
- **`get_dashboard_stats` gives the home's figures** — The dashboard home and the tool now read the same counters. `reservations.pending` counts every pending reservation, as the home and the `?status=pending` list do. New fields: `reservations.thisMonth`, `reservations.overdue` (`departures`, `returns`, the same as `period=overdue`) and `revenue.lastMonthToDate`, the same stretch of the previous month that `monthToDate` compares with. The `daily-briefing` prompt and the `louez://dashboard/summary` and `louez://dashboard/reservations/pending` resources give the same figures.
- **Closures can be continuous** — `settings_update_business_hours` takes `timeMode` on a closure with hours: `continuous` closes from `startDate` `startTime` until `endDate` `endTime`, `daily` (the default, and how closures saved before read) closes each day from `startTime` to `endTime`. The settings read returns the mode.
- **New fields in API and MCP answers** — Each line of a reservation carries `tulipInsured`: `true` or `false` when the line was chosen on its own, `null` when it follows the reservation; `insuredProductIds` now leaves out a product none of whose lines is insured. The reservations list returns `depositStatus`, `depositAuthorizationExpiresAt` and each line's product `images`, and the calendar returns `pickupLocationSnapshot` and `returnLocationSnapshot`. The products list returns `unitsInService` and `otherCategories`, and `products_duplicate` (`POST /products/{id}/duplicate`) takes an optional `name` for the copy.

### ✨ New

- **Ask for an integration Louez does not have yet**

  At the end of the integrations list, or when your search finds nothing, tell us which tool you use and how: the request reaches the Louez team, and the reply comes back to your email. Where electronic invoicing is not open to your store yet, one click asks for it.

  Self-hosting: the request tile is hidden on instances Louez does not host, since it writes to the Louez team.

- **Insure only some items of a reservation with Tulip**

  If you offer Tulip insurance as an option, choose it line by line when you create or edit a reservation: insure everything, or only some items. The reservation page, the contract and your customer's account show which items are covered. Reservations made before keep reading as they were.

- **See the email your customer will get before you send it**

  When you decline a request, ask for a payment, record a partial return or change a reservation, "View email" shows the email your customer will receive, before you send it.

- **Try your online advisor before your customers do**

  In the online advisor's settings, "Try the advisor" opens the advisor as your customers see it, in your store's colours, and answers with the settings you are editing, even before you save them. Nothing is kept: closing it or starting over leaves no conversation in your customers' list. Each store can try it up to 50 times a day.

### 🚀 Improved

- **A calmer dashboard, from the home page to the settings**

  The dashboard has a new look: lighter pages, one way of showing lists, tables and empty states, and the same figures everywhere. Reservations, customers, products, analytics, the assistant, your team and every setting were redrawn. The preparation sheet now prints as a checklist, with a box for each unit and lines to sign when it is prepared and when it comes back. Comparing a departure and a return inspection shows what changed side by side, and billing statements open in a drawer from your billing settings.

- **A guided start for a new store**

  Sign-in and store creation were redrawn: a live preview of your store as you choose its name, logo and colour, one clear choice for payments, and a moment that opens your store once it is ready. A new store then finds its first steps in the side menu until it is set up, and the home page suggests one thing at a time. Optional features (the review booster, electronic invoicing, the online advisor and the phone agent) open on a page that explains what they do before you switch them on.

- **A new reservation reads When, What, For whom**

  The New reservation page starts with the dates, then the products, then the customer. Quick durations set half a day, one day, two days or a week in one click. When an address is beyond your delivery area, "Deliver anyway" lets you accept it with the fee you set, and under a disabled button the page says what is still missing.

- **Close your store continuously or a few hours each day**

  A closure with hours over several days is now either continuous, from the first day's time to the last day's, or the same hours each day of the period. Your online store, the marketplace calendar, the hours shown to customers and the phone assistant all follow the mode you chose. Closures saved before keep closing the same hours each day.

- **Create a product on one page, and edit it in place**

  A new product is created on one page, with photos, name, categories, price, deposit and stock in view, and help beside each section. The Templates button fills in the price and stock for five common cases: bikes, numbered units, a flat-rate package, a service and a consumable. An existing product is edited directly in its Product, Pricing, Stock and Accessories tabs, with its figures in the header and its history in its own tab. Drag the rows of the product list to reorder your products.

- **Reminders say where each pickup and return happens**

  Pickup and return reminders, yours and your customers', and your daily schedule now name the place: the customer's address for a delivery or a collection, or which of your locations they come to.

- **See at a glance which notification channels reach you**

  The notification settings open on your four channels, email, SMS, Discord and push, each saying whether it reaches you and what is left to do. Push is switched on for this device right from its card, which offers to install the app first where your phone needs it.

- **Share your store from one window**

  "Share my store" opens the same window from the header, the store switcher and the home page, with the channels to share on, a message you can edit and a QR code in your store's colours, always in view.

- **Sign in with your passkey right from the email field**

  On the sign-in page, click the email field and your browser offers your Louez passkeys in its suggestions: pick one and you are in, without typing anything. "Use a passkey" still opens your browser's passkey window, and the sign-in page now marks the method you used last on this browser with a "Last used" badge. Creating a store has its own page, reached from "Create my store", and if Google refuses a sign-in, the reason now shows on the page you came from. The dashboard no longer invites you to create a passkey: add one from My account, under Sign-in and security.

- **The dashboard fits your phone**

  On a phone, a bar at the bottom of the screen holds Home, Reservations, with its pending requests, Customers and Menu. Its "+" button creates a reservation, a product or a customer, and notifications open from the bottom of the screen. Lists turn into cards, and the settings open on the list of their pages.

- **Your emails have a new look**

  The emails your customers receive now look like your online store: their status at the top, the dates side by side, a photo of each item, and your address and contact details at the bottom. The emails Louez sends you carry the Louez logo, and every email comes with a plain-text version.

- **Your online store, refined**

  A store that never chose a header layout now shows its photo beside the text. The text on your buttons is picked to stay readable on your colour, in the store, the emails and the PDFs. The confirmation page speaks of delivery only when there is one, and of an email only when your store sends it. On a small screen, the search with dates stays usable and the calendar keeps its seven days, in the visitor's language. In the store editor, "Back" returns to the dashboard page you opened it from.

### 🔁 Changed

- **Louez Cloud plans are redrawn**

  On Louez Cloud, the Subscription page shows what each plan includes. Every plan has unlimited products and customers, online payments, the online advisor, your Google reviews on your store and the API. Pro adds a custom domain and review requests sent automatically after each return. Ultra adds the AI phone agent, white label and the multi-store overview. SMS top-ups cost €0.12 per SMS on pay as you go and Pro, and €0.07 on Ultra. When you reach a limit, the button takes you to the plan that lifts it. On a plan without the AI phone agent, the agent stops answering calls, and your number stays reserved without being charged.

  Self-hosting: none of this applies. Without Louez billing, every store keeps every feature, with no limit and no upgrade prompt.

- **The AI assistant opens beside the page, with ⌘J**

  The dashboard's AI assistant now opens in a panel beside the page you are on, with ⌘J on a Mac or Ctrl+J on a PC, instead of ⌘⇧K. When a plan limit stops it, its button leads to the plan that lifts it, and a question asked again is no longer saved twice.

- **reeent has its new look in Louez**

  The reeent card in Settings → Sales channels and the Get known page show reeent's new logo. Coming from reeent (`/login?from=reeent`), the sign-in page reads "Welcome to reeent × Louez" with both logos and the three steps to get listed on reeent: create your Louez account, complete the checklist, go live on reeent. With platform billing on, it also shows the reeent launch offer and how many spots are left; without it, the offer is left out.

### 🩹 Fixed

- **A customer's notes save on their own**

  Notes on a customer are saved even when the rest of their record is incomplete, and leaving a note or a form with unsaved changes now asks first.

- **Sales analytics show the exact period**

  Under the sales chart, the period starts and ends at the exact dates in your store's time zone, and large numbers read with a regular thousands separator.

- **Sign-in and sign-up follow your language**

  The sign-in and sign-up pages now open in the language of the link you followed, then in your browser's, then in French. An old cookie no longer overrides that choice, and following a link never changes your dashboard language. Leaving the demo keeps its language too.

- **Your custom message reaches every customer email**

  The subject and message you write in a notification template now also go out with quotes, accepted quotes, payment requests, deposit requests and review requests. A custom reminder subject shows the reservation number instead of `{number}`.

---

## [2.4.0] - December 11, 2026

### 🤖 API & Agents

- **Create a reservation from the API or an assistant** — `POST /reservations` and the `reservations_create` tool create a quote or a confirmed booking of catalog products, picked up at the store. Prices are those the online store's checkout would charge for the same cart, the stock is checked as a confirmation checks it, booking over the stock or past the turnover buffer needs the account owner's approval in Louez, and an idempotency key is required so a retry never books twice. Custom lines, typed prices, discounts, delivery and insurance stay in the dashboard.

### 📞 Voice Agent

- **Direct live audio** — The phone agent now streams Twilio audio to OpenAI GPT-Live, with store context, selectable voices and language-aware voice previews. Business tools remain in the application backend.
- **Call reliability** — Adds authenticated sessions, interruption handling, idempotent booking tools and usage reconciliation.

### 🔐 Management Account

- **Passkey sign-in** — Management users can create a passkey after signing in with Google or email, or from their account settings. Compatible browsers show a discreet invitation and prefer passkeys on later sign-ins after successful setup or use. Existing sign-in methods remain available; storefront customer accounts are unchanged.
- **Secure key management** — Registration and removal require a recent sign-in. WebAuthn verifies the origin, challenge, signature and device user verification; only public credentials are stored. Hidden support widgets no longer suppress the setup invitation.

### 🐳 Self-Hosting

- **49 database migrations applied automatically at startup** — From `0079_passkeys` through `0127_deposit_return_deadline`. The Docker image applies them when it starts; `docker compose pull && docker compose up -d` upgrades the bundled stack.

- **Voice deployment update** — Upgrade the web app and voice relay together, apply migration `0080_gpt_live_voice` after `0079_passkeys`, and configure the OpenAI key on the relay. The previous ConversationRelay/Gather, ElevenLabs and Deepgram voice configuration is replaced. Follow the [voice migration guide](docs/ai-phone-receptionist.md) before deploying.

- **Passkey migration** — Migration `0079_passkeys` adds the passkey table and widens `verification.value` to `text`, preserving existing data. Docker installations apply it at startup. Keep `AUTH_URL` aligned with the public management origin and use HTTPS (localhost is supported for development); no new environment variable is required. See the [deployment and security notes](docs/architecture/passkeys.md).

### ✨ New

- **A staging instance can stay out of search results**

  Self-hosting: set `LOUEZ_SEARCH_INDEXING=off` on a staging or test instance to keep it out of search engines. Every page then answers `noindex, nofollow`, in its robots meta tag and in an `X-Robots-Tag` header, robots.txt disallows the whole site and names no sitemap, and the sitemap is empty. Without the variable, or with `LOUEZ_SEARCH_INDEXING=on`, nothing changes and your stores stay indexable. It is read when the server runs, so the prebuilt image needs no rebuild. Never set it on an instance that serves real stores.

- **An account given a temporary password chooses its own first**

  An account can be marked to change its password at the next sign-in. Signed in with that temporary password, the person lands on a page that asks for it once more and for a new password, and reaches nothing else until it is saved: the dashboard, the onboarding, the API and the dashboard's actions all refuse the session meanwhile, and saving signs out every other device. Reusing the temporary password is refused. Signing in instead with an email code, an email link, Google or a passkey opens the account straight away and deletes the temporary password, as does a password reset by email code: nobody can sign in with it afterwards, and a password can be set again later from the account page. API keys and OAuth connections are not affected.

  Self-hosting: migration `0120` adds `users.must_change_password`, false for every existing account. To hand someone an account with a password you chose, give the account that password, then set the column to true, for instance `UPDATE users SET must_change_password = true WHERE email = 'person@example.com';`. No sign-in screen or API call can set it.

- **Archive closed reservations to keep your daily list focused**

  A completed, cancelled, rejected or declined reservation can now be archived from its page. It leaves your daily reservations list, the calendar, the planning and the product timelines, and goes to the new Archive page (the archive button in the Reservations header). There you can search by reservation number or customer name and filter by the year the rental starts, on a computer as on a phone.

  Archiving changes nothing else: the reservation keeps its status, amounts, payments, balance, deposit, refunds, documents and history, and stays in the customer's page, the exports, the invoices, the statistics and the API. Its contract downloads as it was stored. The reservation's page shows when it was archived, and Restore puts it back where it was.

  A reservation cannot be archived while money about it is still open: a rental not fully paid, a payment request not paid, a deposit still held, a card authorization not settled or one the customer may still confirm, or a refund still in progress, including one made directly in Stripe. The Archive button then stays disabled and says why. While a reservation is archived, its money stays as it is: it cannot be sent a payment request, take a payment, a deposit or a card hold, be refunded, or have its payments deleted, and the customer's deposit link no longer opens. Restore it first. A refund made directly in Stripe is still recorded.

  For an integration, `POST /reservations/{id}/archive` and `POST /reservations/{id}/restore` (MCP: `reservations_archive`, `reservations_restore`) archive and restore a reservation, and `GET /reservations` takes `archived` (`include` by default, `exclude` or `only`) and `year`. `GET /reservations/archive/years` (MCP: `reservations_list_archive_years`) gives the years the archive holds, and `GET /reservations/{id}` gives `archivedAt` and `archiveBlockers`. Archiving needs a key that can read payments. The calendar and the planning leave archived reservations out.

  Self-hosting: the migration that adds the archive runs when the image starts.

- **Ask customers the details your rentals need**

  Add your own questions to the customer record, such as a licence number, a shoe size or an emergency contact, or start from a ready-made template. Choose which ones customers answer at checkout, whether they are required, and for which products: a question about the rider can be asked once per rented ski. Sensitive answers stay hidden by default on the customer record and out of exports.

- **Be found by AI assistants**

  ChatGPT, Claude, Perplexity and Gemini now get a clear picture of your store. Your online store publishes an llms.txt page, in your store's language: who you are, where you are, your opening hours, how booking, deposits, pickup and delivery work, and every product with its rate for each rental period, linked to its page. Product pages describe each of their rates to search engines and assistants, and say when a deposit applies. A new "Get known" entry in the sidebar is always there, with "First customers" and "Be found by AI". The AI page shows what an assistant still lacks to recommend you (a description, your address, your opening hours, products with a photo and a price), with a button to fix each one, and what assistants brought you over 28 days. In Analytics, a new "AI assistants" view shows, for the period you pick, the visits that came from ChatGPT, Perplexity, Claude, Gemini, Copilot and others, their share of all your visits, the bookings made during those visits, and how often their robots read your store, by assistant. Get known keeps a short summary you can fold, never lose.

  Product page visits are now counted in your traffic: before, a product page reached by its readable address was not recorded.

- **Build on Louez with the public API reference, in beta**

  The REST API's reference is now public at `/api/v1/docs` on your Louez address, with its OpenAPI document at `/api/v1/openapi.json`: every operation the API exposes, what it takes and what it answers, and how to connect with an API key from Settings > Integrations > MCP. The REST API page of your dashboard now links to it. The API is in beta, so operations may still change; every change is announced in this changelog.

- **Choose how each product is handed over**

  Turn on "Customize per product" in Settings > Delivery (shown once delivery is on, off by default), and each product gets its own pickup and delivery, in the "Pickup and delivery" section of the product form: your store's setting (the default), pickup only, delivery required, or your customer's choice. Until then, and while delivery is off, every product follows your delivery settings and the product form shows no such section. Turned off later, the modes you chose are kept, and apply again once you turn it back on. A product that sets its own shows "Pickup only" or "Delivery required" on its page, on its card and in the cart. A pickup-only product is picked up even when your store delivers every booking; a delivery-required product is delivered and collected, never picked up.

  A reservation cannot hold a pickup-only product and a delivery-required one: the cart and the checkout name them and ask your customer to make two reservations. The same rule applies to the reservations you create or edit in the dashboard and to those an assistant or the API creates. A delivery-required product cannot be booked while your store's address is not on the map: the product form, the cart and your launch checklist say so.

  The minimum order for delivery now applies only to a delivery your customer chooses: an order that must be delivered, by your store's setting or by its products, is never refused for its amount. In a store that delivers every booking, a reservation you create by hand now asks for the collection address too, as the checkout always has.

  Self-hosting: migration 0121 adds the `delivery_mode` column to products, set to the store's setting for every existing product. The image applies it at start-up.

- **Get your first customers with "Get known"**

  A new page, Get known, walks you through three moves that bring the first bookings: send your store or one of its products to the people who know you (WhatsApp, SMS, email, Facebook, or a link to copy), save a QR code poster for your counter or window, and add your booking link to your Google Business Profile. Mark each step done, or "not for me" when it does not fit your shop. The page counts the visits your shared links and QR code brought over the last 28 days, by channel. Your home page shows the next step until you finish or hide it, and the Share button of your store card now uses the same links.

- **Hide your store from search engines**

  A new switch in Online store → Search, "Hide store from search engines", asks search engines and AI assistants not to index your storefront: every page says noindex, robots.txt disallows the whole site, the sitemap is empty and llms.txt is no longer served. A hidden store also stays off the reeent marketplace, and is taken off it if it was listed; to publish it there again, let search engines index it first. Anyone with the link can still open the storefront and book. A store created through the API can start hidden with `allowSearchIndexing: false`, for a draft or a test store.

- **Know when a customer confirms or cancels a reservation**

  When a customer accepts or declines your quote, or cancels their request from your online store, you now get an email with the reservation and its dates. Your own changes from the dashboard send you nothing. Turn it off under Settings → Notifications, on the reservation confirmed and cancelled rows.

- **Know when a customer disputes a payment**

  When a customer disputes a payment with their bank, you get an email with the reservation and the disputed amount, so you can respond in Stripe before the deadline. Under Settings → Notifications you can also get it by SMS or Discord, or turn it off.

- **Know when a deposit is not given back in time**

  Under Settings → Reservation rules, you can now set how many days you take to give a deposit back once a rental is returned. It stays off until you turn it on. A returned reservation then shows where its deposit stands: what you collected in cash, by transfer or from a card hold you captured, what you kept for damages, what you already gave back, and what is left to give back and by when. Past that date, the deposit shows under "To check" with the amount still owed. A card hold you captured is money to give back too, unless you record the damages it covers or refund it; one you never captured is no money to give back, so it never shows there. The days are counted on your store's calendar, in its time zone.

  Louez never refunds anyone or records a return by itself: once you have given the deposit back, record it on the reservation. A deposit return you record can now give back money captured from a card hold, and a capture refunded through Stripe no longer stops you from recording the return of a deposit you took in cash. Your assistant and your scripts read the same follow-up: `payments_list_overdue_deposit_returns` and `GET /payments/deposit-returns/overdue` list the overdue deposits, `reservations_get` shows each reservation's, and the inbox gives them as `deposit_return_overdue`. Turning the deadline off hides the follow-up and its alerts; nothing is deleted.

  Self-hosting: the update adds one column to the stores table (migration 0127), applied at start-up.

- **Know which customers signed their contract, and get the others to sign**

  Each reservation now shows whether the customer signed the rental contract, and when and how. A contract you confirm is no longer counted as signed by the customer. Customers sign when they book online, on the payment page or from the link in their emails, or in store by drawing their signature on your device. In your reservation settings, choose whether a pickup without a signature is allowed, triggers a warning, or is blocked until the customer signs.

- **Move to your own Stripe account without pausing your payments**

  If your store takes payments on a Stripe account the platform manages, such as an Express account, you can now switch to a Stripe account of your own from Settings → Payments. You get your own full Stripe dashboard, and refunds of your new payments are no longer blocked when they exceed your available balance. Your current account keeps taking payments while you sign up with Stripe, so nothing changes for your customers; Stripe asks you to verify your identity and your bank account. You can resume the sign-up later, or cancel the switch, and your current account carries on as before. If Stripe finished the switch a moment before you cancel, the page says so instead.

  As soon as Stripe lets your new account take payments, your new payments go to it, and the store's owner gets an e-mail. Stripe holds the first payout of a new account for a while; the date is in your Stripe dashboard. The dashboard home also offers the switch in a banner you can hide for 30 days, and a refund blocked by your balance links to it. Only members who manage the store's settings see these offers.

  Payments taken on your former account stay there, and so do their refunds, holds and disputes. In a reservation's payment history they carry a "Former Stripe account" badge, and open in your former Stripe space. Settings → Payments shows your former account, with its available and pending balance and a link to its Stripe space, for as long as money or open refunds, holds or disputes remain on it. When other stores you don't manage still use that account, its balance and Stripe space are shown only to members who manage all of them, and the same goes for an account your store still uses with other stores; the refunds of your store's payments still work from their reservations.

- **Partner links**

  Campsites, hotels and tourist offices that already send you customers can now earn a commission for it. In Get known → Partners, add a partner with a percentage of the rental or a fixed amount per booking, and give them their link, a QR poster in your colours with your logo to print for their front desk, or a ready message by email or WhatsApp. A customer who comes through the link and books within 30 days is credited to that partner automatically; you choose how long a link holds, from 7 to 90 days. Customers recommended by word of mouth can type the partner's code at checkout, and you can offer them one of your promo codes, applied automatically. You can also credit a partner when you create a booking yourself, or change it on any reservation's page. Each partner gets a monthly statement: what is due once the rental is over, what is coming, what you marked as paid and what is left, with a CSV export, and you can adjust a commission after a partial refund, with a reason. Your partners get their own space in your store's colours, with your logo and your home photo, without an account: what they will receive, what is coming and what they were paid, their recent bookings, their link and poster, and email notifications for each new booking, each payment and a monthly statement. They never see anything about your customers. When a month ends with commissions left to pay, it shows in Needs a look. You pay your partners yourself; no money goes through Louez. AI assistants connected to your store can read your partners and their statements.

- **Print a preparation sheet for each reservation**

  The menu of a reservation's page now opens its preparation sheet, in place of printing the page itself: a page made for paper, in a new tab, with its own Print button. It gives the handover and return times in your store's time zone and where they take place, the customer and their details, each item with its options and quantity, the units assigned and how many are still to assign, the accessories that go with it and the required ones the reservation lacks, what was recorded for each rented unit, and your team's notes apart from the customer's. A box next to each item lets your team tick it once it is ready. Fields you flag as sensitive, such as an identity document's number, are never on the sheet.

  The same sheet is in the API (`GET /api/v1/reservations/{id}/preparation-sheet`) and for connected assistants (`reservations_get_preparation_sheet`), with the link to its printable page. A key that cannot read customers gets it without the customer's details, the addresses and the notes.

- **Record a refund you gave by hand through an assistant or the API**

  Your assistant (with `record_refund`) and your scripts (with `POST /payments/{paymentId}/refund-records`) can now record a refund you already gave outside Louez, in cash, on your card terminal, by bank transfer, by cheque or otherwise, against one payment you took by hand. Each one waits for your approval on a Louez page, which shows the refund, the payment it gives back, what was already refunded and what stays refundable, in the payment's own currency. Louez only records it: no money moves. When you issue invoices, its credit note is issued once, even if invoicing fails for a moment: Louez tries again on its own.

  Partial refunds can follow one another up to the payment's amount, in the payment's own currency and to its own precision: no decimals in yen. Two refunds sent at the same moment can never give back more than the payment between them, and a refund recorded after your approval was given ends that approval. The dashboard's refund dialog records through the same rules, and now also refuses a payment taken online through Stripe. A payment taken online is refunded through Stripe instead, with `refund_payment`.

- **Record items returned before the rest**

  When a customer brings back part of an ongoing rental early, record it from the reservation's page with "Partial return": choose the units that came back one by one, and a quantity for the rest of each line, several lines at once. What came back is available again for other bookings from that moment, plus your turnover buffer; what is still out stays booked until the end. A unit that comes back damaged can go into maintenance at once. The rental price, the totals and the security deposit do not change, and "Mark returned" still closes the reservation as before.

  Each line shows what came back and what is still out, with every return and its time. A return recorded by mistake can be cancelled while the rental is ongoing; if the stock it freed has been booked since, you are told, and can keep it booked over your stock on purpose. Moving the end of a reservation, or extending it, now checks only what is still out.

  Your customer gets one email per return, listing what came back and what is still out, with the reminder that the price does not change and that the deposit stays held until everything is back. Untick "Notify customer by email" in the dialog to send nothing that time, or turn the "Partial return" email off in Settings > Notifications. Cancelling a return sends nothing. Assistants and the API record, list and cancel returns with the same rules (`POST /reservations/{id}/returns`, `GET /reservations/{id}/returns`, `POST /reservations/{id}/returns/{returnId}/cancel`).

  Self-hosting: migration 0125 adds the `reservation_item_returns` and `reservation_item_return_units` tables and new history entry types. The image applies it at start-up.

- **Record payments and deposit returns through the REST API**

  Your scripts and integrations can now record a payment on a reservation, record a deposit you gave back, and delete a payment through the REST API, with an API key that may change payments. Each one first answers with a preview of what it will do and a link for the key's owner, and runs once they approve it on that Louez page and you send it again with the approval, whatever the key's confirmation setting. The MCP tools `record_payment`, `record_deposit_return` and `delete_payment` work the same way and now answer with the payment's details and a receipt. Sent again with the same idempotency key after it was recorded, a payment is not recorded twice: you get the first answer back.

  Two deposit returns recorded at the same moment through the deposit-return operation (`record_deposit_return`, or `POST /reservations/{reservationId}/deposit-returns`) can no longer give back more than the deposit you collected: the second one sees the first and is refused. The dashboard assistant now refuses a negative amount on anything but an adjustment, as the MCP tools already did.

- **Refund an online payment from the reservation's payment history**

  You can now refund a payment your customer made online without leaving Louez, even when your Stripe account's own dashboard has no refund button. In a reservation's payment history, each Stripe payment has a "⋯" menu (shown when you point at the line or reach it with the keyboard, always shown on a phone or tablet) with two actions:

  - **Refund**: refund all or part of the payment, back to the card or means that paid it. The amount starts at what is left to refund, and you choose a reason ("Requested by the customer" or "Duplicate payment") and can add a note for your team. Before you confirm, Louez shows the card it goes back to, the payment, what was already refunded and what stays refundable after this refund. The money leaves your Stripe balance, and any platform fee taken on that part is given back to you. No message is sent to your customer, and a credit note is issued when you invoice the payment. A refund cannot be undone, and clicking twice still refunds once; while it is being sent the dialog stays open. Louez also guards against refunding twice from another tab, after a reload or by a teammate: while a refund of the payment is still being processed, it says so instead of refunding again, and if the same amount was refunded in the last 10 minutes, it shows when and by whom and asks you to confirm before refunding it again.
  - **View in Stripe** opens the payment in your Stripe dashboard, in a new tab, on the Stripe account it was taken on. If your account uses Stripe Express, it reads **Open my Stripe dashboard** and opens your Express dashboard instead.

  Refund is greyed out, with the reason, while the payment has an open dispute, while Stripe has not settled it yet, or when your role does not allow refunds. It does not appear on refunds, on deposit authorizations, on failed payments or on payments already refunded in full. After you confirm, the line shows the refund in progress and updates on its own until Stripe confirms it, without reloading the page. A refund that fails says why on the line, and the reservation's history names the team member who made it.

  For an integration, `POST /payments/{paymentId}/refunds` now documents these two answers, `REFUND_ALREADY_IN_PROGRESS` and `REFUND_REPEAT_UNCONFIRMED`, and the `confirmRepeat` field; they apply to the dashboard, an API key's refund still waits for a person's approval. `GET /reservations/{id}` (MCP: `reservations_get`) now gives each refund's amount, currency, date, failure and the person who made it from the dashboard (`requestedBy`), and lists the disputes on its online payments (`disputes`). `payments_open_stripe_dashboard` (`POST /payments/stripe/dashboard`) takes an optional `paymentId` to open Stripe's dashboard on that payment.

- **Refund an online payment through an assistant or the API**

  Your assistant (with `refund_payment`) and your scripts (with `POST /payments/{paymentId}/refunds`) can now refund all or part of a payment your customer made online, back to the card that paid it, through Stripe. Each refund waits for your approval on a Louez page, which shows the amount, the card it goes back to, the payment, what was already refunded and what stays refundable, in the payment's own currency. The money leaves your Stripe balance; the platform fee on that part is returned. No message is sent to your customer.

  One approval gives one refund, never two, even if the request is sent again or Stripe is slow to answer. If Stripe has not answered yet, the refund shows as pending, and `get_refund` (or `GET /payments/{paymentId}/refunds/{refundId}`) tells how it ended; reading it more often than every 30 seconds shows the same state. Stripe can still refuse a refund after your approval, for example if a dispute was opened meanwhile: the refund then shows as failed with the reason, and nothing else changes. A dispute opened just before Louez sends the refund refuses it and leaves your approval unspent; once the dispute is over, ask again. Partial refunds can follow one another; a refund made in between ends an approval given before it. In the dashboard, you refund from the reservation's payment history.

- **Try Louez in a demo store of your trade**

  A rental business can now try Louez in one click, without an account: /demo/ski, /demo/velo and /demo/evenementiel open a store of its own for that trade, with a catalog, invented customers and bookings, and a day already under way. The visitor books on the storefront as a customer would, with a simulated payment, then sees the booking arrive in the dashboard, checks equipment out and handles the deposit. Nothing is sent, charged or published from a demo store, and it is deleted after 24 hours. "Create my free store" leads to the sign-up.

### 🚀 Improved

- **A step your assistant hands you keeps one link**

  When your AI assistant hands you a step only you can take in Louez, such as connecting Stripe, adding the billing card or approving a team invitation, its link now stays the same for the whole step. If the assistant asks again, you get the same link with more time to use it, and the link it gave you earlier opens the same page. `handoffs_get` (`GET /handoffs/{id}`) now returns the link as `url`, so the assistant can give it to you again, and the inbox's waiting step opens that page directly. If the assistant asked again while the page was open, nothing is done when you click: the page shows the request as it is now and asks you again, so you only ever approve what you read.

- **Choose which events reach your phone**

  Settings → Notifications has a Push column: turn push notifications on or off for each reservation and payment event, not only for new reservations. Rejections, pickups and completions, which you make yourself, no longer show an email switch that could never send anything.

- **Confirm a reservation over your stock**

  Accepting a request or confirming a quote that your stock no longer covers is no longer a dead end. Louez shows you which products are short, with the size or colour each line asked for, and how many are left, and you can confirm it anyway: the reservation then shows as overbooked in its history and in your inbox, as when you create or edit one over your stock. This works from the reservations list, a product's reservations and the reservation's page, and a paid request that lost its stock can now be confirmed this way.

  When it is the turnover buffer you keep between two rentals that stops lines of the reservation, Louez lists them and lets you confirm anyway, with less time between those rentals: the history marks it as a short turnaround, and the confirmation adds nothing to your inbox since you chose it. Editing that reservation or the one next to it no longer lists it in your inbox as overbooked, and a reservation you create or edit anyway when only the buffer stops it shows as a short turnaround too, not as overbooked. A reservation short both ways asks you twice, once for the buffer and once for the stock. A unit you assigned to the reservation that another booking needs, and a consumable you have run out of, still stop the confirmation: remove or replace the unit, then confirm again.

  An assistant or an app connected to your store can confirm over your stock or past the buffer too. Louez first gives it a link for you: you see the products that are short on a Louez page, and the reservation is confirmed only once you approve it there. Your in-app assistant leaves that choice to you on the reservation's page. Your customers cannot accept a quote your stock or your buffer does not cover, and a payment does not confirm such a request: they wait until you confirm it yourself or free up the stock.

- **See what a plan change costs before you confirm it**

  When you pick another plan or billing interval, the dialog now shows the amount charged today, or the day the new plan starts. A change that costs more is charged at once and applies right away. A cheaper one starts at the end of the period you have paid for, so you keep your current plan until then: the plan page shows the pending change, and you can keep your current plan instead.

- **See your Stripe balance before you refund an online payment**

  When you refund an online payment from a reservation's payment history, the summary now shows your available Stripe balance in the payment's currency. If the refund is more than that balance, Louez says so before you confirm: how much Stripe will debit from your bank account, or, when your balance is already negative, the negative balance the refund brings it to. You then tick a box to confirm the refund for the amount shown, and it goes through as usual. Changing the amount asks you to confirm again, and an amount within your balance asks nothing. When Stripe does not tell the balance in time, the dialog works as before. Stripe accounts the platform covers, such as Express accounts, work differently: see "A refund past your Stripe balance waits for your balance".

- **Self-host Louez with every feature unlocked and no Louez billing in sight**

  With billing off (the default), every store gets every feature with no plan limit, and the plan, billing, referral and platform-admin pages, the upgrade and referral prompts, Louez Cloud's terms of service and its offer on the sign-in page are gone; the sign-in page still links the privacy policy. Online payments now only need `STRIPE_SECRET_KEY` and `STRIPE_CONNECT_WEBHOOK_SECRET`, without plan prices, and the dashboard AI assistant works for every store once an AI provider key is set. A multi-store self-host no longer names LumyCloud as the host in its legal notices; Louez Cloud sets `LOUEZ_HOSTED_BY=lumycloud`.

- **The API refuses a request that does not say what it means**

  The REST API now answers an error instead of guessing in three cases. A request body sent in another format than JSON is refused with `415`. An operation that takes no body, such as duplicating a product, refuses one. And when the address names one record while the body names another, the request is refused with `400` and the code `PATH_PARAMETER_CONFLICT`; repeating the same id in both is still fine. A request built as the API reference documents it is not affected.

- **You approve the payments, overbookings and team removals your assistant asks for**

  When a connected assistant or an API key asks to record a payment or a deposit return, delete a payment, remove a member, cancel an invitation, or confirm a reservation over your stock or past your turnover buffer, nothing happens until you approve it. The assistant gives you a link: you open it signed in to Louez, read Louez's own summary of the action, and approve or refuse. This holds even on a connection whose confirmations are turned off. You have nothing to set up; actions you take yourself in the dashboard, or ask the in-app assistant for, run as before.

  For an integration, the first call of these actions now answers `APPROVAL_REQUIRED` (HTTP 412) instead of `CONFIRMATION_REQUIRED`, with a link for the key's owner in `data.details.approval.url`. Poll `GET /handoffs/{id}` (MCP: `handoffs_get`) with the approval's id, at least `pollAfterSeconds` apart, until its status is `approved`, `completed`, `failed` or `expired`. Only `approved` means to send the same request again with that id in `Louez-Confirmation` (MCP: `confirmationToken`). For `completed`, do not execute it again; for `failed`, read `failure` and `decision`; for `expired`, request another approval only if the action is still wanted. An integration that sends the confirmation token back, as before, gets `APPROVAL_REQUIRED` again and changes nothing, so it cannot carry these actions out without a person. A token issued for them before this release no longer works. Every other confirmation is unchanged. The API reference's "Approvals" section lists every answer.

  Before, the first call answered:

  ```json
  {
    "status": 412,
    "data": {
      "code": "CONFIRMATION_REQUIRED",
      "details": { "preview": { "summary": "…" }, "confirmationToken": "…", "expiresAt": "…" }
    }
  }
  ```

  Now it answers:

  ```json
  {
    "status": 412,
    "data": {
      "code": "APPROVAL_REQUIRED",
      "details": {
        "preview": { "summary": "…" },
        "approval": {
          "id": "…",
          "url": "https://…/handoffs/…",
          "status": "pending",
          "expiresAt": "…",
          "pollAfterSeconds": 30,
          "decision": null
        },
        "confirmationToken": "…"
      }
    }
  }
  ```

- **Your assistant reads what you decided, and why**

  When your AI assistant asks to invite someone to your team, the approval page now has a field where you can add a few words for the assistant (500 characters at most) before you approve or refuse. The assistant reads your answer in `handoffs_get` (`GET /handoffs/{id}`) as `decision`: approved or refused, when, and your words if you added any. If you approve but the invitation can no longer go out, for example because your team has no seat left, the assistant reads that you approved and why it could not be done, instead of a refusal. Your words are kept as plain text.

- **Your storefront's "Powered by" line names your trade**

  On Louez Cloud, the "Powered by" line at the bottom of your storefront now says what Louez is for your kind of shop, in your visitor's language. A bike shop reads "Powered by Louez, bike rental software", and the link opens the Louez page for bike rental. Ski, tool, watersport and sound-and-lighting shops get the same line for their trade. Louez reads the trade from your catalog's products and categories, and only when one trade clearly leads. Other shops read "Powered by Louez", which links to the Louez home page. Self-hosted instances keep their "Powered by Louez.io" line.

### 🔁 Changed

- **A refund past your Stripe balance waits for your balance**

  If your Stripe account is one the platform covers, such as an Express account, the platform can no longer advance a refund your available Stripe balance does not cover. When you refund an online payment for more than that balance, the refund dialog says your balance does not cover it and the refund button stays greyed out. When your balance holds something, a button refunds that amount now instead: it fills in the amount, and you confirm it as any refund. To refund your new payments past your balance, move to your own Stripe account: the dialog links to your payment settings, where you can switch without pausing your payments. Payments already taken stay on your current account, and their refunds still come out of its balance. When other stores you don't manage share that Stripe account, the dialog doesn't show its balance, and a refund it doesn't cover is still refused. Refunds you are already sending count against your balance until Stripe makes them, so two refunds sent at the same moment, even on two reservations, cannot together go past it. When Stripe does not tell your balance, the dialog asks you to try again in a moment, and nothing is refunded.

  Stripe accounts you manage yourself, such as Standard accounts, are not affected: Louez still warns you and asks you to confirm, and Stripe debits your bank account.

  For an integration or an agent, `refund_payment` (`POST /payments/{paymentId}/refunds`) refuses such a refund with `REFUND_EXCEEDS_AVAILABLE_BALANCE`, whose `details` give the available balance, the amount requested and the currency, before any approval is asked or used, and answers `REFUND_BALANCE_UNAVAILABLE`, which you can retry, when Stripe does not tell the balance or the account. An approval already given stays valid for its hour: nothing was refunded, and you can carry it out once your balance covers it, or ask for a smaller amount.

- **Existing stores keep their pay-as-you-go pricing when the offer for new stores changes**

  Until now, a store with no pricing stored on its subscription paid whatever `PAYG_DEFAULT_PRICING` said at the time, and a store with no subscription row also got the current `PAYG_FREE_RESERVATIONS`. Changing either variable repriced those stores without notice. Every store now pays the pricing written on its own subscription row. `PAYG_DEFAULT_PRICING` is gone: a new store gets the built-in ladder, and `PAYG_FREE_RESERVATIONS` only applies to stores created afterwards. Switching between a plan and pay-as-you-go, a subscription that ends, a referral reward and an admin save no longer change what a store pays.

  Self-hosting: billing is off unless `LOUEZ_BILLING=cloud`. Nothing is written for self-hosted stores, single-store or multi-store: no new subscription or fee rows, no month-end invoices, no referral rewards, and no Stripe Connect fee on reservation payments, so customers' payments reach the store in full. Louez sets no SMS or AI-credit quota, since you pay your own providers, and refuses platform charges (plan checkout, SMS and AI top-ups). Rows an earlier version wrote are kept but no longer used: fees recorded before the upgrade are never invoiced, and a plan subscription already running on your Stripe account keeps renewing until it is cancelled. Migration `0081_pricing_version` adds `subscriptions.pricing_version` and backfills it on existing subscription rows where it is null and `pay_as_you_go_config` is set; it does not read `LOUEZ_BILLING` or any other variable, and changes no price.

  Louez Cloud: set `LOUEZ_BILLING=cloud` in the environment before deploying. Migration `0081_pricing_version` backfills `pricing_version` only on rows that already hold a `pay_as_you_go_config`, whatever `LOUEZ_BILLING` says, so rows without one stay untagged. Confirm with the read-only audit (`pnpm payg:audit-pricing`) that no row has an empty config and no store lacks a row. At start-up, the app logs an error when `LOUEZ_BILLING` holds a value other than `off` or `cloud`, or when `LOUEZ_MODE=platform` and `STRIPE_PRICE_PRO_MONTHLY` are set but `LOUEZ_BILLING` is not.

### 🩹 Fixed

- **A declined card can be retried on a marketplace booking**

  When a customer's card is declined while paying for a marketplace booking, the booking now stays pending while they try again with another card. It is confirmed once they pay. If the payment page expires unpaid, the booking is cancelled. You still get a message for each declined attempt, and it appears in the reservation's history.

- **A deposit hold is placed once on the customer's card**

  Asking for a deposit hold twice at the same moment, with a second click, from two tabs or through an assistant, now places a single hold on the customer's card. When Stripe is slow to answer or fails, Louez asks about the same hold instead of placing another: until Stripe confirms or refuses it, the reservation says the hold is not confirmed, your inbox shows it, and no second hold is placed. Releasing or capturing a hold only ever touches that hold: one your customer authorized in the meantime stays on their card and on the reservation. A second authorization of a deposit already held is released, and Louez keeps asking Stripe until it is; the payment history shows it as being released, never as a hold, and your inbox tells you when Stripe has not confirmed the release after half an hour. When Stripe never confirms a hold you asked for, the reservation's deposit section lets you close the request, after checking the Payments of the Stripe dashboard of the account it was asked on. Louez first looks for that hold itself and records it if it finds it and it matches your request; otherwise the request is closed and you can ask for a new hold. If Louez finds a hold for your request that no longer matches it (its amount, card or reference was changed in Stripe), the request stays open and Louez tells you: cancel that hold in Stripe, then close the request again; until Stripe shows it cancelled, Louez does not close the request, even when a later search no longer finds that hold. If you capture it in Stripe instead, Louez does not record that amount and the request stays open: contact Louez support. Closing cancels nothing at Stripe: should that hold appear later and match your request, Louez records it when Stripe reports it, as the reservation's deposit if it has none, and releases it if another hold already secures it, so closing while a hold exists can leave an extra hold on your customer's card for a while. An authorization you see in Stripe that Louez has not recorded is handled from Stripe: cancel it there. A failed attempt no longer warns you once another hold succeeded, and the payment history keeps only the latest failed attempt.

  What is not covered yet: a hold your customer gives on their own page while one you asked for is still unconfirmed can place two holds; the second is released. The expiry date shown for a hold is the date the bank gives it up, and a hold placed before you changed Stripe account can still be captured or released. Deleting your account also drops any release Louez still owed: such an extra hold then stays on your customer's card until it expires.

- **A deposit hold stays on the reservation once the rental is paid**

  When your customer authorizes the deposit before paying for a request, the paid reservation now keeps that hold: it shows the deposit as held, on the card that carries it, and no longer offers to place a second hold. A captured deposit stays captured. A released or failed deposit still takes the card your customer pays with, so you can place a hold on it again.

- **A duplicated product keeps its photos**

  A product you duplicate shares its photos with the original. Removing or replacing a photo on one of them, or deleting one of its versions after an AI enhancement or a background removal, no longer deletes the photo the other one still shows: a photo now leaves your storage only once nothing in your store uses it any more, whether a product, a unit, a past reservation, a category, your storefront's logos and banner photos, or an inspection. A reservation keeps showing the photo of the product it booked, even once the product no longer uses it.

  In the product form, removing a photo from a new unit deletes it only if it was uploaded in that form, never a photo already saved on another product's unit.

- **A refund reads as a refund, said made only once Stripe confirms it**

  On a reservation's page, a refund of an online payment no longer shows as money received. The online payment tile in the Payments card now tells the latest of the rental's online money: the payment received, or a refund of it, with a minus sign, as the payment history shows a refund recorded by hand. Louez counts a refund as soon as Stripe makes it, but only says it was made once it knows Stripe settled it:

  - A refund your assistant asked for reads "Refund in progress" until Stripe confirms it, then "Refund made".
  - A refund made in Stripe's own dashboard, or by Louez before refunds were tracked to the end, reads "Refund issued at Stripe": Stripe made it, and Louez has no word on whether it settled.
  - A refund Stripe failed reads failed and struck out, never as money given back.
  - A payment refunded in full is labelled refunded only when each of its refunds is known made. Otherwise, for example while one of them is in progress, or when one may have no line of its own as with some older refunds, the payment reads "Refund issued at Stripe".

  The reservation's history no longer calls a refund "Payment updated" with a plus sign. It names the refund and its state as above, with the amount given back and, for a refund your assistant asked for, the person who approved it. This also applies to the lines written earlier by the dashboard's online refunds and by refunds recorded by hand. Nothing in them is rewritten. The line Stripe adds when a payment is refunded now says what Stripe counted on the payment at that moment, for example "Stripe counts €30.00 of refunds on this payment", as information: that count includes refunds still in progress.

  On your customer's account page, a refund listed among the payments reads refunded, issued or in progress, never "paid", and a refund that failed is not listed. A payment refunded in full reads refunded only as above. The page's history shows Stripe's count of a payment's refunds only when no refund of that payment has a line of its own among the payments, as with the oldest refunds, and words it as an amount Stripe counted, not as money received.

  When you edit a reservation's total, the hint under the difference now reads what the customer actually paid. If they paid more than the new total, it gives the amount to refund. If they still owe money, it says what is left to pay, and promises no refund. For example, a 100.00 reservation with 60.00 paid, lowered to 80.00, now reads "Remaining: 20.00" instead of offering a 20.00 refund.

  For an integration, `GET /reservations/{id}` (MCP: `reservations_get`) now lists `refunds`: each refund asked with `refund_payment`, its status as `get_refund` gives it, its payment row once Stripe made it, and who approved it.

- **A reservation keeps its currency when your store's changes**

  After you change your store's currency, the reservations made before keep theirs. Deposit holds, payment requests, the online payment of a reservation, extensions, the contract, and the emails and text messages that state an amount now use the currency the reservation was booked in, not your store's current one. The reservation page of your dashboard and its edit form show it too. A deposit capture or a card refund is counted in the currency of the hold or the payment it takes from; a hold placed in your store's former currency is captured from your Stripe dashboard. A card payment taken in another currency no longer counts toward what a payment request, an online payment or an extension still asks for.

- **A reservation you create by hand gets the product's promotion**

  A reservation you create from the dashboard now gets a product's promotion, as a booking on your online store does: the same product, dates and quantity cost the same in both. A promotion counts when it runs on the day you create the reservation. The new reservation form shows the price before the promotion struck through, next to the price your customer pays. A price you type by hand is never discounted. The reservation keeps its promotion when you change its dates or quantities later, even after the promotion has ended. A product you add to an existing reservation gets the promotion running on the day you add it, while the lines already booked keep their price.

- **A size promised to one booking is no longer offered to another**

  When a reservation asks for a size without choosing its colour, or leaves any other choice open, Louez now keeps units of that size for it: a later booking that needs them is refused online, and asks you to confirm an overbooking in the dashboard, instead of promising more units than you have. Confirming a quote or a request whose assigned unit has since gone to another booking is refused too, and tells you which unit to replace. Assigning a unit that such a booking needs tells you your stock is short.

- **A size your customer leaves open stays yours to choose**

  When a customer books without picking a size or a colour, on the product page, in the quick add or from the suggested accessories, the reservation no longer shows a size they never chose. It shows "Size: to be chosen", and you assign any unit that fits.

- **A write that may have gone through is never run twice**

  A retry with the same idempotency key no longer runs a write again when Louez does not know how the first call ended. Before, a write that answered `500` was run again by its retry, even when the first call had already saved it, so a payment could be recorded twice. Now a retry with the same key answers by how the first call ended: a call that succeeded returns its stored result; a call Louez refused before doing it (such as `CONFIRMATION_REQUIRED`, `PERMISSION_DENIED` or `RESERVATION_BUSY`) runs again; a call whose outcome Louez does not know (it ended on an error Louez did not expect, or its outcome was not recorded) answers `OPERATION_OUTCOME_UNKNOWN` with `details.operationId` and never runs again. Then check the current state, and use a new key if the write is still needed; a write that asks for a confirmation needs a new preview, as the old token is spent if the write went through. If you do not know how a call ended, retry it with the same key: the answer says which it was.

- **AI assistants read the same figures as your dashboard**

  When you ask ChatGPT, Claude or the dashboard assistant about your revenue, your bookings or your best products, they now get the figures your dashboard shows, up to the minute. Until now they read a summary built overnight, a day late and only for stores already online, so they could answer €0 while your dashboard showed payments taken that day. Revenue is the rental payments you received, card and cash alike, on the day you cashed them in, without deposits or refunds. Today and the month follow your store's time zone, on the dashboard home too. Sales show in your store's currency: if you changed currency, payments taken in the old one are left out of the totals, and the assistants tell you how much they were.

- **An API key can now reach your team, subscription and online store**

  When you create an API key in Settings > Integrations > MCP, you can now give it rights on your online store, your team, your subscription and your integrations, as read only or read and write, like the other areas. "Full access" now includes them for the keys you create from now on, and "Read only" reads them too. Before, a key made in the dashboard could not reach these areas even with full access, and its calls to them were refused with `PERMISSION_DENIED`.

  Keys you already have keep the rights they had: create a new key to give these areas to an integration. Removing a member, cancelling an invitation and adding the card Louez bills you on still ask for your approval or hand you a page, whatever the key holds.

- **Availability is right on a server that is not in UTC**

  On a self-hosted instance whose server ran in another time zone than UTC, the stock check compared a booking's end with the wrong hour: a booking that ended an hour or two into a new one could go unseen, or one that was over could still block. The app now sends its dates to the database in UTC, whatever the server's time zone. A server in UTC, the default of the Docker image, was not affected.

- **Cancelled marketplace bookings give their consumables back to your stock**

  When a confirmed or ongoing marketplace booking is cancelled on the marketplace, its consumable items now go back to your stock, as they do when you cancel from the dashboard. If you complete or cancel a booking at the same moment the marketplace cancels it, your change is kept. A marketplace booking that expires before payment now shows its cancellation in the booking's history.

- **Checkout keeps the address your customer typed**

  At checkout, the address, postal code and city your customer types for themselves stay as typed. Leaving the field or pressing Enter no longer swaps them for another address, and neither does a search that answers late or fails. A suggestion fills them only when the customer picks it from the list, and a pick that is still loading when anything in the three fields changes fills nothing. After a pick, a postal code or a city the customer corrected stays when they edit the street, and the picked location is dropped as soon as the address differs from it.

  In every address field, an address answer that arrives after the person typed something else, or after they left the page step, is now ignored, and an old list of suggestions no longer replaces a newer one.

- **Connect Stripe even when your store description has formatting**

  Connecting or reconnecting Stripe from Settings > Payments failed with "Error during Stripe setup" when your store description used bold text or several paragraphs. Your description now reaches Stripe as plain text, and the connection goes through.

- **Customers can pay the balance left after a deposit**

  When a store takes only part of the rental online, the customer's account now shows the reservation as confirmed with the balance still due, and its amount. A "Pay the balance" button opens a payment of exactly what remains, until nothing is left; the reservation then reads "All set". The balance is shown in the reservation's own currency, and a rental that has ended can still pay what it owes.

  A customer who comes back to an interrupted checkout after their booking was confirmed now sees what remains to pay, with a link to their booking, instead of being told that no further payment is needed.

  No charge is rounded above what is owed. In currencies without decimals, such as the yen, every rental charge, the balance the customer sees and the remaining amount on the reservation round down to the currency's smallest unit: ¥100.60 owed is charged ¥100, and a leftover below one yen counts as paid.

  When what a customer owes goes down, the payment pages they have open close, so they cannot pay the old amount: after you record a payment by hand, lower the total, cancel or reject the reservation, or delete a refund you recorded, and when a refund fails at Stripe. A payment the customer completed in that same moment is kept: it shows on the reservation as paid above its total, and you refund the difference.

  For integrators: each reservation in the API's reservation list now includes its `currency`.

- **Customers who pay at checkout see that their payment was received**

  When a customer pays a booking on your online store without being signed in as that booking's customer, they come back from the payment page to a page that says their payment was received, with the booking's number and your store's name. Before, they landed on a sign-in page that said nothing about the payment. When Louez has recorded that the confirmation e-mail went out, the page says so. The page shows nothing else about the customer or the booking, and its address carries nothing that would open it again elsewhere. Its one button opens the booking after the customer signs in with a code sent to the booking's e-mail address, even when someone else is signed in on that computer.

  A customer signed in as the booking's own customer still comes back to the booking itself. If Louez has not recorded the payment yet when the customer comes back, the page says the payment could not be verified yet, never that it was received.

  Once the payment is recorded, the cart of the browser that made the booking is emptied, once, so the items just paid for no longer show in it. Opening someone else's link, or an old confirmation again, leaves a cart as it is. If the customer leaves the payment page without paying, the cart stays as it was and they can pick the payment up again.

- **Delivery addresses are the ones you or your customer choose**

  The address fields that need a precise location (the delivery and collection address at checkout and on a reservation you create or edit, your pickup points and the delivery simulator, your store's address at onboarding and on your online store's contact page) no longer swap what was typed for the first address the search finds. Before, leaving such a field could quietly replace the text with another address, and the delivery fee was then computed from a place nobody chose.

  Now the typed text stays, and the field says under it to choose the address from the list, or to place it on the map where the field offers one. Coming back to the field, or pressing Enter, shows the suggestions for that text again; the arrow keys and Enter pick one. Until an address is chosen, no delivery fee is computed: the checkout's delivery step cannot continue and a reservation you create cannot be saved, as before when the address was missing. When you edit a reservation, each delivery or collection address must be chosen from the list or placed on the map before the reservation can be saved, or that leg moved back to the store.

  At checkout, choosing delivery now starts the address from the one your customer gave, even when they typed it rather than picking it: a tap on the field shows the matching suggestions to confirm it. An address search that does not answer within 10 seconds is given up, so the field never stays stuck on its spinner, and pressing Enter or coming back to the field searches again. Addresses already saved with their location are left as they are.

- **Editing a reservation checks your stock**

  When you add a product to a reservation, raise a quantity or move its dates, Louez now checks that the stock is free, as it does when you create a reservation. If something is short, you see which products and how many are left, and you can save anyway: the reservation then shows as overbooked in its history and in your inbox, until a later edit brings it back within your stock. Moving the dates of a reservation onto a busy period is no longer refused outright.

  If someone else changed the reservation while you were editing it, your edit is not saved and Louez asks you to reload the page, so a total can no longer end up out of step with its lines.

- **Get an email when a customer pays or a payment fails**

  When a customer pays a reservation online, or a payment does not go through, you now receive an email with the customer, the dates and the amount. The emails follow your notification settings, as the new request email now does: turn an event's email off and it stops.

- **Inspection reports show their photos**

  The PDF of an inspection report now shows the photos taken during the inspection, and your logo, whatever format they were saved in. Before, photos taken in the dashboard and logos saved as WebP were left out of the report. This also applies to the reports of inspections already saved: each report is built when it is opened, so it shows their photos too. A photo that can no longer be read keeps its place in the report, marked "Photo unavailable", so the report never hides that it existed. The rental contract's PDF shows a WebP logo too.

  On a self-hosted install that serves its files itself (`S3_PUBLIC_URL=/files`), saving an inspection with photos and changing your profile photo no longer fail.

  The reservation's history names the inspection steps (started, completed, damage found, signed) instead of showing their technical names.

- **Online payments work with the bundled Compose stack**

  On a self-hosted install started with the bundled `docker-compose.yml`, online payments stayed off even with Stripe configured: the Stripe Connect webhook secret set in `.env` never reached the app. The Compose file now passes `STRIPE_CONNECT_WEBHOOK_SECRET` through, so setting it with `STRIPE_SECRET_KEY` turns payments on after `docker compose up -d`.

- **Product performance shows each product's revenue and reservations**

  Asking your assistant for your best-performing products now gives each product's revenue, the payments received for it with refunds left out, and its number of paid reservations, as on the product page. Both used to show zero.

- **Quotes work on new self-hosted installs**

  On a self-hosted install created from scratch, sending a quote or declining one failed, because the database did not know these two reservation statuses. An update now adds them. Existing installs that already accept quotes are not affected.

- **Refunds made in Stripe show on the reservation**

  A refund made from your Stripe dashboard, or a refund of a retained deposit, now appears in the reservation's payments, with its credit note when invoicing is on. The Louez fee taken on a payment goes back in proportion to the money you no longer keep, after every refund and while a chargeback holds the funds.

- **Rejecting a paid request gives back its free reservation**

  When a customer paid online but the booking stayed pending, for example because an item was no longer available, rejecting it from the dashboard now gives back the free reservation it used, and drops any fee not yet invoiced for it, as cancelling it already did.

- **Reservations you create count your stock like online bookings**

  When you create a reservation in the dashboard, Louez now counts your stock exactly as it does for an online booking. A marketplace booking whose hold has expired no longer blocks your dates or the consumables it had set aside, and a line with no size chosen is accepted whenever the units you have left cover it, whatever their sizes, instead of asking you to confirm an overbooking; a quote created that way can be confirmed too. When a consumable is short of what you have on hand, Louez now tells you so.

- **Status changes from the assistant or MCP work like the dashboard**

  When you confirm, reject, cancel, pick up or return a reservation through the dashboard assistant or an MCP client, Louez now does what the dashboard does: it refuses a confirmation when an item is already booked for those dates, sends your customer the same emails, sends you the same notifications, and creates or cancels the Tulip insurance contract. It also records or removes the fees as the dashboard does; until now these changes were not billed. On pay-as-you-go, a confirmation adds the reservation fee, or uses one of your free reservations while you have some, and a marketplace booking also adds the marketplace fee, whatever your plan. Each change appears in the reservation's history under your name, with the rejection reason you gave through MCP, which your customer also receives in the rejection email as on the dashboard, and the marketplace now picks up status changes made this way on its bookings.

- **The buttons on a step your assistant hands you work again**

  When your AI assistant hands you a step only you can take in Louez, such as connecting Stripe, adding the billing card or approving a team invitation, its page has a button to continue or to answer. In current browsers that button led to an error page and nothing happened. It now works: you continue, approve or decline as the page says.

- **Ticking a box at checkout no longer scrolls the page to the top**

- **Variants are managed per product, with a one-click withdrawal**

  Switching off a variant such as Size used to hide it in the dashboard while the online store kept splitting stock by it and kept asking for it on the home page. Switching a variant off now only stops offering it for new products: the products that use it keep it everywhere. To take a variant out of your products, remove it in each product form, or use the new "Remove from products" action in the variant manager, which lists the products and explains what changes before you confirm. Stock is counted as one pool again and upcoming bookings can be served by any unit. A variant still used by products can no longer be deleted by mistake. A product whose units carry a size or colour it never declared now shows that variant in its form, as the online store already did, so saving no longer erases the values. Adding a variant to a product that already has bookings taken without one now saves: those bookings can be served by any unit, and the online store counts them against the whole product so no unit is offered twice.

- **Write your store tagline with clearer guidance**

  An empty tagline field now asks you to describe your business in one sentence. It no longer shows a fictional rental business that could be mistaken for your own saved tagline.

---

## [2.3.1] - October 14, 2026

### 🐳 Self-Hosting

- 🩹 **Empty optional variables no longer break the bundled Compose stack** — `docker-compose.yml` passes unset integrations as empty strings (`${VAR:-}`). The public configuration now treats them as unset instead of rejecting them, which returned a 500 on every page of a fresh `docker compose up -d` with 2.3.0. Reported in #65.
- 🧪 **CI** — The image smoke test boots with the same empty defaults, and the Compose smoke test now loads a page rather than only the health endpoint.

---

## [2.3.0] - October 14, 2026

### 🏪 Storefront & Checkout

- 🛒 **Rebuilt rental storefront** — Customers pick their dates, browse the catalog and add equipment, variants and accessories straight from the product list, then review the cart before booking. Catalog navigation and filters survive page changes, and unavailable stock is filtered out.
- 🖼️ **Full-screen appearance editor** — Live preview, hero text placed anywhere on the photo, store-picked hero layout, favicon and tagline.
- 📅 **Smarter availability** — The rental calendar prefetches and validates availability, seasonal rates show in calendars and price breakdowns, and the return leg is a single choice.
- 💳 **Safer payments** — Pending payments resume without duplicate bookings, false payment confirmations are prevented, Stripe minimums are enforced and failed checkouts are cancelled.
- 🧾 **Checkout refinements** — Address autocomplete, clearer steps and insurance coverage, deposit excluded from product totals, discounts hidden above the store's display cap.
- 🧩 **Embed widget** — Rebuilt around split date and time fields, resizes reliably and ships with a host preview.
- 🔍 **SEO** — Readable product and category slugs, fallback language, Search Console verification setting; OpenFreeMap replaces CARTO for maps.

### 📦 Products & Pricing

- 💶 **Fixed pricing and consumable stock** — Flat-rate items independent of the rental duration, consumables that are sold rather than returned, required accessories and untracked stock.
- 📈 **Pricing editor** — Rate ladders with simulation, seasonal rates allocated across the full rental duration, promotions in product forms and listings.
- 🏷️ **Variants per product** — Variants are managed per product; bookings without a chosen variant float until assignment, and legacy variants and select values are preserved.

### 📅 Reservations, Dashboard & Account

- 🧾 **Billing identity per booking** — Each reservation keeps its own billing snapshot.
- 🔙 **Back navigation** — Calendar and planning restore the viewed date, and the reservation header uses native history.
- 🗓️ **Calendar** — Distinct delivery and return icons; timeline data loads through store-scoped oRPC procedures.
- 🔐 **Permissions** — Store management permissions are enforced on sensitive operations and reflected throughout the interface.
- 👤 **Customer account** — Customers see deposits, reservation updates, inspection reports and fulfillment details, can request a cancellation and delete their account.
- 🛍️ **Sales channels** — Simplified settings and the Reeent marketplace integration: catalog channel, booking API and chromeless storefront.

### 🌍 Languages, Documents & Brand

- 🌐 **Thirteen languages** — The app, documents and demos are aligned with the thirteen website languages; dates and numbers follow the active locale; the checkout language is preserved in customer emails and contracts.
- 📄 **Documents** — Refreshed PDF layouts with insured items marked, storefront bookings printed as signed at booking, Inter embedded so every locale prints its own characters, page numbers that no longer break long documents.
- ✉️ **Emails** — Transactional templates unified around shared design tokens; customer notes surface in the landlord request email.
- 🔑 **Optional password** — Merchants can add a password next to magic-link sign-in, protected by auth rate limits.
- ✨ **New brand symbol** — Adopted across every icon, with versioned PWA icons so installed apps pick it up.

### 🐳 Self-Hosting, Security & Upgrades

- ⚙️ **Runtime public configuration** — `NEXT_PUBLIC_*` values are read by the server at runtime and injected into the page, so one published image works on any domain. Fixes #65.
- 📦 **MinIO** — The withdrawn `minio/minio` image is replaced by the Chainguard build; existing volumes keep working.
- 🗃️ **Automatic schema upgrade** — Fifteen additive migrations (billing snapshots, category slugs, store favicon and tagline, auth rate limits, pricing and stock models). They run at application startup as before.
- 🔒 **Hardening** — Server env kept out of client bundles (SMS, subscription), Search Console ownership verification protected, Stripe refunds no longer counted as revenue.
- 🧪 **QA harness** — End-to-end storefront QA with HTTP checks and a fixture gallery for emails and PDF documents; demo posters are no longer captured during the image build.

> **Self-hosting note:** `docker compose pull && docker compose up -d` upgrades the bundled stack. Existing databases migrate automatically on startup.

---

## [2.2.0] - August 24, 2026

> Also covers the 2.2.1 and 2.2.2 patch tags published the same day.

### 🧾 Electronic Invoicing

- 📑 **Legal invoices on every cash-in** — Invoice numbering, EN 16931 builder, PDF generation and automatic triggers; manual-payment refunds produce credit notes.
- 🔗 **Super PDP integration** — OAuth enrollment, transmission queue and event polling; invoices are transmitted immediately at cash-in; account validation is a pending state that self-heals.
- 📥 **Supplier-invoice inbox** — Received invoices, notifications and manual sync; reception-only setups are a first-class outcome.
- 🏢 **Business customers** — SIREN and VAT capture at checkout; the store VAT regime is synced to Super PDP.

### 📊 Analytics & Dashboard

- 📈 **Sales analytics** — Tiered sales page, rental activity metrics, top customers, manual payments always included; acquisition linked to onboarding.
- 💸 **Stripe payouts** — Payout history with pagination.
- 📱 **Mobile reservations** — Quick actions, confirmation drawer, request acceptance and calendar details on mobile; filter by payment method; bulk contract ZIP export.
- 🏠 **Home** — Today's overdue pickups and returns are flagged; install and push prompts moved to the sidebar; theme toggle shortcut.
- 🗂️ **Storefront** — Category-first browsing mode.

### 📄 License

- 🔓 **Relicensed under the GNU AGPLv3** — Louez is now free and open source under an OSI-approved license. The previous Apache 2.0 + Commons Clause terms are replaced in full.
- ✅ **Commercial use is allowed** — Run your rental business on Louez, self-host it, and modify it, at no cost and with no restriction on charging your own customers.
- ↩️ **Network copyleft** — If you modify Louez and offer it to others over a network, you must make your modified source available to those users under the AGPL.
- ™️ **Trademark reserved** — "Louez" and the Louez logo remain trademarks of Synapsr. The AGPL covers the code, not the brand.
- 🎨 **Third-party assets unchanged** — Nucleo icons are still not covered by the repository license and require a valid Nucleo license; rembg (MIT) and DIS/IS-Net (Apache 2.0) attributions remain in `NOTICE`.

### 🐳 Self-Hosting

- 🟢 **Node 22** — Production image upgraded to Node 22; one-click deploy buttons; contribution guide with DCO sign-off.
- 🗃️ **Two additive migrations** for the e-invoicing schema, run at application startup.

---

## [2.1.0] - August 4, 2026

### 📦 Product Catalog & Inventory

- 🧭 **Redesigned product workflow** — A clearer creation and editing flow with shared controls, sticky actions, and a consolidated product detail hub.
- 🏷️ **Catalog variants and categories** — Reusable size, color, and custom variants plus multi-category product organization.
- 🚲 **Per-unit inventory** — Improved unit distribution, images, capacity validation, and product-level reservation visibility.
- 🖼️ **Non-destructive image editing** — Every uploaded, enhanced, and background-removed version stays available in product image history.
- ✨ **AI product photography** — Optional AI enhancement and one-click background removal through an authenticated private worker.

### 📅 Reservations & Dashboard

- ⚡ **Faster manual reservations** — Streamlined dates, product selection, customer creation, discounts, and deposit overrides.
- 🗓️ **Unified planning** — List, calendar, and timeline views share clearer labels, filters, prefetching, and availability context.
- 🔎 **Richer command palette** — Search products, reservations, customers, and settings from the dashboard.
- ⌨️ **Custom keyboard shortcuts** — Configure dashboard actions to match your workflow.
- 📰 **What's New** — In-app release announcements with per-user read progress, images, and full-size video demos.
- 🎨 **Dashboard refresh** — Consistent settings, breadcrumbs, navigation, analytics widgets, and Nucleo Glass sidebar icons.

### 🐳 Self-Hosting, Security & Upgrades

- ✂️ **Background-removal image** — Release tags now publish `synapsr/louez-background-removal` alongside the web image; the bundled Compose stack wires them together.
- 🗃️ **Automatic schema upgrade** — Six additive migrations add variants, product categories, image history, keyboard shortcuts, and What's New progress. They run at application startup as before.
- ⚡ **Next.js 16.3** — The web app now uses cache components and tighter production output tracing.
- 🔒 **Dependency hardening** — Applicable critical and high production dependency advisories are patched.
- 📄 **License clarity** — Louez is now described accurately as source-available under Apache 2.0 with Commons Clause; Nucleo, rembg, and DIS/IS-Net obligations are documented in `NOTICE`.

> **Self-hosting note:** use the bundled Compose stack (or deploy both release images with the same tag) to enable local background removal. Existing databases migrate automatically on startup. Nucleo icons require a valid Nucleo license.

---

## [2.0.0] - July 23, 2026

### 🤖 AI Assistant

Louez now works for your store around the clock — on your storefront and on the phone.

- 💬 **Storefront AI advisor** — A 24/7 chat assistant that recommends the right gear from your live catalog, checks real availability for the customer's dates, answers questions about your hours and policies, and guides visitors all the way to booking. Brief it in plain language, like a new employee.
- 📞 **AI voice receptionist** — An assistant that answers your store's phone line: it handles questions about products, prices and availability, takes booking requests you review from the dashboard, texts an SMS recap, and can transfer to a human. Pick its voice (with audio preview), its language (8 supported), and whether it answers every call or only outside opening hours.
- ☎️ **In-dashboard phone numbers** — Search and provision a real number in a click, or bring your own.
- 🎙️ **Call recording** — Opt-in recording with dashboard replay and a spoken consent notice.
- 🎛️ **One control panel** — Configure both assistants, replay conversations and calls, and see which chats turned into reservations.
- 💳 **Credit wallet** — Usage-based credits with packs, optional auto-recharge, and per-conversation metering (cloud).

### 🚀 One-Command Self-Hosting

Deploying your own instance is now genuinely one command.

- 📦 **`docker compose up -d`** — A complete, self-contained deployment: bundled MySQL and object storage, automatic schema setup on first boot, an auto-generated secret. No SQL, no external services.
- 🏪 **Single-store mode** — The instance hosts your store, served at the root of the site, with the dashboard under `/dashboard`.
- 🔑 **Password sign-in** — Create your admin account without an email server; plug in SMTP later to enable outgoing email.
- 🖼️ **Bundled image storage** — A private MinIO bucket served through the app, or bring your own S3.
- ☁️ **Cloud & multi-tenant unchanged** — Set `LOUEZ_MODE=platform` to keep the subdomain-routed, multi-store behavior.

### ✨ Redesigned Onboarding & Dashboard

- 🧭 **New onboarding flow** — Live previews, a profile step, and a clearer payment-mode choice.
- ⌘ **Command palette** — Redesigned dashboard shell with a `⌘K` command palette.
- 📅 **Reservation editing** — Product-availability tracking and conflict surfacing while editing.
- 🗺️ **Delivery map links** on the calendar.

---

## [1.8.1] - July 9, 2026

### 🚲 Fleet & Unit Inventory

Track and manage every individual unit of your equipment.

- 🏷️ **Unit lifecycle** — Unit status split into lifecycle, downtimes and derived availability.
- 🔧 **Downtime & retirement** — Record repairs, retire units, and edit current downtime from row actions.
- 🩹 **Repair suggestions** — Suggest downtime straight from a return inspection.
- 🚚 **Fleet management UI** — Streamlined unit declaration in the product form, thumbnails in inventory rows.
- 🔒 **Availability hardening** — A single canonical availability core, period-aware capacity, in-transaction unit locking.
- 🐳 **Docker fix** — Empty-database setup now works in the production image.

---

## [1.8.0] - July 2, 2026

### 🎁 Referral Program

Reward your merchants for bringing in others.

- 🔗 **Server-side attribution** across the apex and app, with a qualifying-event reward grant, ledger and clawback.
- 📊 **Referral hub** — "How it works" popover, a sidebar free-reservations gauge, and a referred-side invite banner.

### 💳 Pay-as-you-go Billing

- 💶 **New billing mode** — New stores default to pay-as-you-go; owners can switch between subscription and pay-as-you-go.
- 🎟️ **Free-reservation allowance** and a migration to Stripe Standard.

### 🔔 Notifications & PWA

- 📲 **Web push** notifications for the dashboard.
- 📱 **Installable PWA** — The merchant dashboard installs to the home screen.
- ⏰ **Admin reminders** and a daily digest.

### 🛡️ Tulip Insurance

- 🤝 **Tulip integration** — Insurance options in reservation management, quote previews, and legacy backfill.

### 📈 Analytics

- 📊 **Product event tracking** across dashboard and storefront, with consent-exempt storefront tracking.

---

## [1.7.0] - March 17, 2026

### 🤖 Dashboard AI Chat

- 💬 **AI chat assistant** in the dashboard, with conversation history and admin notifications.

### 🧩 Integrations & Embedding

- 🔌 **MCP server** — API-key-authenticated MCP server with a dashboard UI.
- 🗓️ **Embeddable widget** — A date picker / calendar you can embed on external websites, with business hours and delivery trust badges.

### 💶 Pricing & Delivery

- 📈 **Seasonal pricing** — Inline editing with multi-period calculations and a pricing-curve preview.
- 🕐 **Multiple time ranges per day** in business hours.
- 🚚 **Leg-based delivery model** with a different return-address option.
- 🏷️ **Discount display** — Show the highest discount on product cards.

### 📤 Data & Payments

- 📁 **Data export** for payments, reservations, and products.
- 💳 **Intermediary payment page** to avoid 24h Stripe session expiry.

---

## [1.6.0] - January 29, 2026

### 🔍 Inventory Inspection (Equipment Condition Reports)

Complete inspection system for documenting equipment condition at pickup and return.

- 📋 **Inspection templates** — Customizable checklists at store, category, or product level
- 📷 **Photo documentation** — Capture unlimited photos with thumbnails and captions
- ✍️ **Digital signatures** — Customer signature capture with IP tracking
- 📊 **Condition ratings** — 4-level scale (Excellent, Good, Fair, Damaged)
- ⚠️ **Damage tracking** — Flag damage, add descriptions and cost estimates
- 🔄 **Departure vs Return comparison** — Side-by-side view showing condition changes
- 📄 **PDF reports** — Professional inspection documents (État des Lieux)
- ⚙️ **Configurable modes** — Optional, Recommended, or Required inspections
- 🌍 **Full i18n** — All 8 languages supported

### 🏪 Multi-Store Dashboard

Manage all your stores from one place.

- 📊 **Aggregated metrics** — Total revenue, reservations, customers across all stores
- 📈 **Store comparison** — Performance table with plan badges and growth indicators
- 📉 **Revenue trends** — Chart comparing stores over time
- ⚠️ **Plan limits alerts** — Warnings when stores approach their limits
- 🔗 **Quick access** — Multi-store link in store switcher dropdown

### 🚚 Delivery System

Flexible delivery options for your customers.

- 🎛️ **Three modes** — Optional (customer chooses), required, or included (free)
- 📍 **Distance pricing** — Calculate fees based on Haversine formula
- 🗺️ **Google Places** — Address autocomplete with geocoding
- 🔒 **Server validation** — Secure fee recalculation prevents manipulation
- 📄 **Confirmation display** — Delivery address shown on confirmation page

### 💳 Payment Enhancements

More flexibility for collecting payments.

- 📨 **Payment requests** — Send payment links via email/SMS from dashboard
- 🔐 **Deposit authorization** — Hold funds on customer cards without charging (Stripe manual capture)
- 📊 **Configurable deposits** — Set deposit percentage (10-100%) for online payments
- 🔓 **Auto-login** — Customers automatically logged in after payment completion

### 📦 Unit Tracking

Track individual items with unique identifiers.

- 🏷️ **Unit identifiers** — Serial numbers, license plates, or custom IDs
- 📋 **Assignment selector** — Assign specific units to reservations
- 📄 **PDF contracts** — Assigned units shown in rental contracts
- 🔢 **Quantity management** — Pre-create slots based on product quantity

### ✨ Settings & UX

- 💾 **Floating save bar** — Sticky pill appears when forms have unsaved changes
- 🎨 **Smooth animations** — Backdrop blur and subtle transitions
- ♿ **Accessibility** — ARIA attributes and motion-reduce support
- 🔄 **Reset functionality** — Discard changes with one click

### 💰 Subscription Updates

- 💶 **New pricing** — Pro 49€/month, Ultra 159€/month
- 🧾 **Prices HT** — Display excluding tax with Stripe automatic tax
- 🎫 **Early bird removed** — Discount offer concluded

### 📅 Calendar Improvements

- 🔝 **Smart sorting** — Products with active reservations appear first
- 📊 **Usage-based** — Sorted by reserved quantity for quick visibility

### 🛠️ Developer Tools

- 🌱 **Database seed script** — `pnpm db:seed --email=dev@example.com`
- 🏪 **4 test stores** — Different configurations, pricing modes, plans
- 📦 **Realistic data** — Products, customers, reservations, payments, analytics
- 🔒 **Production safe** — Script refuses to run in production

### 🔧 Other Improvements

- 📏 **Unlimited pricing tiers** — Removed 5-tier limit on long-duration pricing
- 👤 **PostHog identification** — User attribution for session replays
- 🏢 **Business customers** — Company info displayed on reservation detail

### 🐛 Bug Fixes

**Security & Validation**

- 🛡️ NaN validation and GPS coordinate range checks in delivery
- 🔒 httpOnly cookie for store selection (XSS protection)
- ⚡ Parallelized multi-store metrics queries (N+1 fix)
- 💰 Delivery fees rounded to 2 decimal places

**Email Compatibility**

- 🖼️ SVG logos converted to PNG (Gmail, Outlook, Yahoo)
- 📎 CID attachments instead of data: URIs

**Internationalization**

- 🌍 50+ missing translation keys added across 8 languages
- 📍 Fixed misplaced paths (accessories, checkout, confirmation)
- 🔤 Hardcoded French strings replaced with i18n calls

**Stripe**

- 💳 Persist customer ID on creation (prevents duplicates)

**Routing**

- 🔗 Fixed double-slug issue on subdomain routing
- 🔀 Absolute URLs for all server-side redirects

**UI**

- 📐 Reduced sidebar spacing for small screens
- 🎨 Improved AlertDialog button styling

### 🗃️ Database Migrations

- `0020_closed_impossible_man.sql` — Unit tracking tables
- `0021_add_delivery_fields.sql` — Delivery fields on reservations

---

## [1.5.0] - January 27, 2026

### 🔒 Security Hardening

Comprehensive fixes from a full security audit.

- 🛡️ **Content Security Policy** — Strict CSP headers for all external services
- 🚫 **Open redirect protection** — Login callback URL validation
- 🔍 **Input validation** — IP extraction, validation, and anonymization utilities
- 🖼️ **Image whitelisting** — MIME type checks, size limits, path traversal prevention
- 🔐 **Action hardening** — Parameter validation across all server actions

### 📦 S3 Image Uploads

Secure, scalable image storage replacing base64.

- ☁️ **S3 upload endpoint** — Authenticated, validated, sanitized file uploads
- 🚫 **Base64 blocked** — All schemas reject data URIs, accept only S3 URLs
- 📊 **Progress indicators** — Real-time upload feedback in all forms
- 🔒 **Defense in depth** — Store membership verification, MIME whitelisting

### 📊 PostHog Analytics

Product analytics for data-driven decisions.

- 📈 **Server-side tracking** — Event utilities for backend operations
- 🖥️ **Client-side SPA tracking** — Automatic pageview capture
- 🏪 **Full coverage** — Dashboard and storefront instrumented
- 🔒 **CSP compatible** — Reverse proxy support for strict environments

### 📍 Google Places API

Smart address autocomplete for store locations.

- 🔍 **Autocomplete** — Real-time address suggestions via Places API
- 🗺️ **Geocoding** — Automatic lat/lng extraction from selected address
- 🧩 **Integrated components** — Updated AddressInput and AddressMapModal

### 🚀 Onboarding Overhaul

A smoother, localized first-run experience.

- 🌍 **Country & currency** — Auto-detected from browser locale
- 🕐 **Timezone derivation** — Automatically calculated from country
- 📧 **Dynamic email locale** — Replaces hardcoded French locale
- ✏️ **Slug editing** — Improved generation and editing UX
- 🎨 **Theme simplification** — Light/dark only
- ✅ **Validation fixes** — Translated schemas, error translation, logo upload fix

### 🔔 Discord Admin Notifications

Real-time platform monitoring for operators.

- 📡 **17 event types** — Auth, subscriptions, payments, stores, reservations, settings
- ⚡ **Fire-and-forget** — Never blocks caller operations
- 🏷️ **Rich formatting** — Store links, plan badges, event context
- 🔇 **Clean messages** — Link embed suppression

### 💰 Pricing Tiers Editor

More intuitive pricing configuration.

- 🎯 **Target price input** — Set desired price, auto-calculate discount
- 💵 **Total cost input** — Set total cost, derive per-unit price
- 📐 **Strict tier enforcement** — Snap durations to defined tiers
- 🔢 **6-decimal precision** — Accurate discount calculations
- 👁️ **Price preview** — See prices at common durations (1, 3, 7, 14, 30 days)

### 🎁 Referral System

Word-of-mouth growth with tracking and rewards.

- 🔗 **Unique codes** — `LOUEZ-{nanoid}` per store, cookie-persisted
- 📊 **Dashboard page** — Stats cards, referrals table with plan/status badges
- 🔄 **Tracking** — Referred stores linked to referrer during onboarding
- 🎁 **Rewards** — 3 free Ultra months for successful referrals

### ⚙️ Settings Redesign

Unified settings experience with vertical navigation.

- 📋 **Sidebar navigation** — Desktop sidebar with icons, mobile dropdown
- 🛡️ **Admin settings** — Trial days configuration (platform admins only)
- ⏱️ **minRentalHours** — Clear hours-based minimum rental duration

### 🎨 Dark Logo

Theme-aware branding for documents.

- 🌓 **Dark logo upload** — Separate logo for light backgrounds
- 🧠 **Smart resolution** — Automatic logo selection per context
- 📄 **Applied everywhere** — 14 email templates, PDF contracts, reminders

### ✨ Other Improvements

- 🔒 **CSP updates** — Rules for Gleap, PostHog, Google, S3 providers
- 🗃️ **Database migrations** — Discount precision, strict tiers, trial days, referrals
- 🌍 **8 languages updated** — All new features translated (fr, en, de, es, it, nl, pl, pt)
- 🐛 **Bug fixes** — Decimal input on Firefox, currency symbol alignment, tax cache

---

## [1.4.0] - January 20, 2026

### 🔔 Notification Center

A unified hub to manage all your customer communications.

- 📬 **Multi-channel** — Send via Email, SMS, or Discord from one place
- ✏️ **Custom templates** — Personalize messages for every event
- 👁️ **Live preview** — See exactly what customers will receive
- 🌍 **Full i18n** — Templates adapt to customer language

### ⏰ Smart Reminders

Never let a customer forget their booking.

- 📤 **Pickup reminders** — Automatic notifications before rental starts
- 📥 **Return reminders** — Gentle nudges before items are due back
- ⚙️ **Configurable timing** — Set hours in advance per event type

### 📅 Calendar Superpowers

New views to manage your fleet at a glance.

- 📊 **Timeline view** — See all reservations on a horizontal timeline
- 📦 **Products view** — Track each unit's availability individually
- 🗓️ **Better month view** — Multi-day reservations display beautifully
- 🎨 **Visual polish** — Color-coded bars and smooth interactions

### 🏠 Redesigned Dashboard

A smarter home that adapts to your business.

- ✨ **Adaptive UX** — Different layouts for new, growing, and active stores
- 📋 **Floating checklist** — Setup progress always visible
- 📱 **QR code & sharing** — One-click share your storefront
- 👋 **Personal greetings** — Time-aware welcome messages
- 🎨 **Animated gradient** — Subtle, modern visual touch

### ✨ Other Improvements

- 🎨 **New favicon** — Fresh blue icon for browser tabs
- 🔵 **Updated brand color** — Refined primary blue (#2b62ef)
- 📊 **Better analytics** — Improved Umami & Gleap integration
- 💬 **SMS fixes** — Proper accents and special characters

---

## [1.3.0] - January 17, 2026

### 💳 Online Payments

Accept payments directly on your storefront with **Stripe Connect**.

- 🔗 **Stripe Connect** — Seamless onboarding for cloud and self-hosted
- 🔒 **Deposit holds** — Authorize without charging, release or capture later
- 📊 **Payment tracking** — Real-time status in reservation details
- ✨ **Instant access** — Magic links for customers to track their booking

### 📱 SMS Notifications

Reach your customers directly on their phones.

- 📤 **SMS Partner** — Send SMS notifications (more providers coming)
- ⏰ **Reminders** — Automatic pickup & return reminders
- 🔗 **Access links** — Send reservation links via SMS
- 📈 **Plan limits** — SMS quotas based on subscription

### 🛒 Accessories & Upsells

Boost your average order value.

- 🔗 **Related products** — Link accessories to main items
- 💡 **Smart suggestions** — Display on product pages
- ⚡ **One-click add** — Quick add to cart

### 🧾 Tax Management

Handle taxes your way.

- 📊 **Custom rates** — Set your VAT or sales tax
- 🏷️ **Per-product** — Override rates for specific items
- 👁️ **Display modes** — Show TTC or HT prices
- 📄 **Compliant invoices** — Tax breakdown on documents

### ✏️ Reservation Editing

Modify bookings without starting over.

- 📅 **Change dates** — Adjust rental periods
- ➕ **Add items** — Include extra products or services
- 💰 **Price adjustments** — Manual discounts or surcharges
- ⚠️ **Conflict warnings** — See availability issues before saving

### 🏢 Business Customers

Better B2B support.

- 🏛️ **Company profiles** — Store business details & VAT numbers
- 📍 **Billing address** — Separate from store location
- 👔 **Customer types** — Distinguish individual vs business

### 📅 Calendar Export

Sync with your favorite calendar.

- 📆 **ICS feed** — Google, Apple, Outlook compatible
- 🔄 **Live sync** — Auto-updates as bookings change
- 🔑 **Secure tokens** — Regenerate anytime

### ✨ Other Improvements

- 📊 **Umami analytics** — Privacy-friendly tracking
- 🐳 **Auto migrations** — Database updates on Docker startup
- 💀 **Loading skeletons** — Smoother page loads
- 🎨 **Redesigned UX** — Better reservation details, smarter contrast

---

## [1.2.0] - January 15, 2026

### 💼 SaaS Subscriptions

Louez Cloud now supports paid plans.

- 📊 **Plan limits** — Products, reservations, customers per plan
- ⬆️ **Upgrade prompts** — Clear modals when approaching limits
- 💳 **Billing portal** — Manage subscription from settings
- 🌍 **Multi-currency** — EUR, USD, GBP supported
- 🎉 **Early bird** — Launch discount displayed

### 🛍️ Storefront Improvements

- 👁️ **Product preview** — Quick view without leaving catalog
- 📅 **Inline date picker** — Select dates in catalog header
- 🖼️ **Store favicon** — Your logo as browser tab icon

### 👥 Team Management

- 👤 **Collaborator limits** — Team size based on plan
- ⚙️ **Unified settings** — Everything in one place

### ✨ Quality of Life

- 🖱️ **Drag & drop** — Upload images by dragging
- ⏰ **Business hours** — Enabled by default
- 🖼️ **Better logos** — SVG to PNG for PDFs

---

## [1.1.0] - January 15, 2026

### 🌍 6 New Languages

Louez now speaks **8 languages**!

- 🇮🇹 Italian
- 🇳🇱 Dutch
- 🇵🇹 Portuguese
- 🇩🇪 German
- 🇪🇸 Spanish
- 🇵🇱 Polish

### 🚀 Easier Setup

- 🔧 **Auto database setup** — Fresh installs configure themselves
- ✉️ **Modern magic links** — Beautiful, branded emails
- 🔐 **OAuth improvements** — Better errors, auto account linking

### ✨ Quality of Life

- ⏰ **Advance notice** — Date pickers respect your settings
- 🖼️ **Product thumbnails** — Images in manual reservations
- 🌙 **Dark mode charts** — Statistics look great everywhere
- 💱 **Multi-currency** — Use your store's currency

---

## [1.0.0] - January 14, 2026

### 🎉 Initial Release

The first public release of Louez!

**Core Features**

- 🏢 **Multi-tenant** — Multiple stores, one installation
- 📦 **Products** — Catalog, categories, pricing tiers
- 📅 **Reservations** — Full workflow management
- 👥 **Customers** — Database with rental history
- ✉️ **Emails** — Automated notifications
- 📄 **PDF contracts** — Professional agreements
- 🎨 **Storefronts** — Branded booking sites
- 👥 **Teams** — Role-based permissions
- 📊 **Statistics** — Revenue & insights
- 🌍 **i18n** — French & English

---

<div align="center">

_For upgrade instructions, see the [documentation](https://louez.io/docs)._

</div>

---

---

<a id="changelog-fr"></a>

# Changelog (Français)

> [🇬🇧 English](#changelog) | 🇫🇷 **Français**

Toutes les évolutions notables de Louez sont documentées ici.

---

## [À venir]

---

## [3.0.0] - 20 décembre 2026

### 🎨 Louez V3 : une nouvelle apparence

Louez 3.0 redessine tout le produit : le tableau de bord, la boutique en ligne et les emails, sur ordinateur comme sur téléphone, en mode clair comme en mode sombre. Vos réservations, vos produits, vos clients et vos réglages ne bougent pas : seule leur présentation évolue, et quelques éléments ont changé de place.

- **Un tableau de bord plus calme** — Les boutons principaux sont noirs, le menu repose sur un fond gris clair et les pages sur un fond blanc, et la couleur est réservée à ce qui demande votre attention. Les statuts se lisent à une pastille grise et un point de couleur. Les listes et les tableaux fonctionnent tous de la même façon, les pages vides montrent ce qui viendra les remplir, une page qui n'arrive pas à charger le dit et propose de réessayer, et Louez vous prévient avant de quitter des modifications non enregistrées.
- **Un accueil qui lit votre journée** — Un calendrier de la semaine s'ouvre sur l'agenda du jour, dans l'ordre des heures. Les départs et les retours des jours précédents jamais enregistrés sont réunis dans un bandeau, et les demandes en attente sont triées par urgence. Pour créer, utilisez **Nouvelle réservation** en haut de l'écran : son menu propose aussi un nouveau produit, un nouveau client et **Partager ma boutique**.
- **Produits et réservations repensés** — Un produit se crée sur une seule page, à partir d'un modèle si vous le souhaitez, et se modifie directement dans ses onglets. Une nouvelle réservation suit l'ordre Quand, Quoi, Pour qui, avec des durées rapides. L'assurance Tulip peut ne couvrir que certains articles d'une réservation.
- **Sur téléphone** — Une barre en bas de l'écran donne l'Accueil, les Réservations, les Clients et le Menu, avec un bouton « + » pour créer.
- **Votre boutique en ligne et vos emails** — La boutique garde vos couleurs, avec des boutons lisibles et une recherche qui fonctionne sur petit écran. Les emails que reçoivent vos clients ressemblent à votre boutique, indiquent où se passent chaque retrait et chaque retour, et sont accompagnés d'une version texte.
- **Plus lisible pour tout le monde** — Des textes plus contrastés, des cases et des interrupteurs mieux visibles, une meilleure navigation au clavier et des libellés pour les lecteurs d'écran, en suivant les règles d'accessibilité du web (WCAG).
- **Une visite de ce qui change** — À leur première visite après la mise à jour, les comptes existants découvrent une présentation illustrée en trois étapes du nouveau Louez et de l'endroit où trouver de l'aide. La page Nouveautés détaille ce qui a changé de place, page par page.

### 🐳 Auto-hébergement

- **3 migrations appliquées automatiquement au démarrage** — De `0128_documents_reservation_idx` à `0130_store_extra_features` : `0128` ajoute un index sur `documents.reservation_id`, `0129` ajoute une colonne `reservation_items.tulip_insured` qui peut être vide (elle l'est sur les lignes existantes, qui suivent toujours le choix d'assurance de la réservation), et `0130` crée une table `store_extra_features` vide, utilisée par Louez Cloud. L'image Docker les applique quand elle démarre ; `docker compose pull && docker compose up -d` met à niveau la stack fournie. Rien à lancer à la main.

- **Une nouvelle version majeure de l'image** — Les images sont publiées sous `3.0.0`, `3.0`, `3` et `latest`. Si vous fixez `LOUEZ_IMAGE_TAG` à `2` ou `2.4`, passez-la à `3` (ou retirez-la pour suivre `latest`) pour recevoir cette version.

- **Aucune variable d'environnement à ajouter, renommer ou supprimer** — `.env.example`, `docker-compose.yml` et les schémas d'environnement sont inchangés. Les emails que Louez envoie aux loueurs affichent désormais l'icône de Louez, servie depuis `NEXT_PUBLIC_APP_URL` (déjà définie par le fichier Compose fourni) ; sans elle, leur en-tête affiche le nom seul.

- **Toutes les fonctionnalités restent débloquées** — Sans `LOUEZ_BILLING=cloud`, chaque boutique utilise la formule auto-hébergée : toutes les fonctionnalités, aucune limite fixée par Louez sur les produits, les clients, les réservations, l'équipe, les SMS ou les crédits IA, aucune incitation à changer de formule, et les pages de facturation restent indisponibles. Les changements de formules de Louez Cloud décrits plus bas ne concernent pas votre instance.

- **Mêmes images de base, même version de Node** — Les images de base et la version de Node sont inchangées. Le thème de la nouvelle apparence est livré déjà généré dans l'image (`apps/web/graphical/generated/`) ; son éditeur ne se charge qu'avec `next dev`, jamais dans un build de production. Pour construire depuis les sources, les Dockerfiles copient aussi le paquet de l'éditeur conservé dans le dépôt (`apps/web/graphical/packages/editor-1.0.4.tgz`) et son correctif (`patches/`), dont pnpm a besoin pour l'installation figée.

- **La démo tourne dans le navigateur** — `/demo` et `/demo/<métier>` simulent désormais une location dans le navigateur du visiteur, sans créer de boutique, et les routes `/api/demo/start`, `/api/demo/warm` et `/api/demo/event` sont supprimées. Les comptes de démo laissés par une version précédente sont toujours supprimés à leur expiration.

- **La présentation de la V3 ne demande aucun réglage** — Les comptes créés avant le 20 décembre 2026 à 17 h (heure de Paris) la voient une fois, à leur première visite du tableau de bord ; les comptes créés ensuite arrivent directement sur le tableau de bord.

### 🤖 API et agents

- **`reservations_list` avec `period=today` renvoie toute la journée** — Sans `operation`, la liste donne ce qui part ou revient aujourd'hui, et ce qui a été remis ou rendu aujourd'hui, à l'heure de la boutique (elle ne donnait que les départs du jour, à l'heure du serveur). `operation=departure` garde les départs seuls.
- **`period=overdue` sur `reservations_list`** — Liste ce que les jours précédents ont laissé en plan : une remise jamais enregistrée (confirmée, début avant aujourd'hui) ou un retour jamais enregistré (en cours, fin avant aujourd'hui). `operation` garde l'un des deux.
- **`get_dashboard_stats` donne les chiffres de l'accueil** — L'accueil du tableau de bord et l'outil lisent désormais les mêmes compteurs. `reservations.pending` compte toutes les réservations en attente, comme l'accueil et la liste `?status=pending`. Nouveaux champs : `reservations.thisMonth`, `reservations.overdue` (`departures`, `returns`, les mêmes que `period=overdue`) et `revenue.lastMonthToDate`, la même période du mois précédent, à laquelle `monthToDate` se compare. Le prompt `daily-briefing` et les ressources `louez://dashboard/summary` et `louez://dashboard/reservations/pending` donnent les mêmes chiffres.
- **Une fermeture peut être continue** — `settings_update_business_hours` accepte `timeMode` sur une fermeture avec horaires : `continuous` ferme du `startDate` à `startTime` jusqu'au `endDate` à `endTime`, `daily` (par défaut, et la lecture des fermetures enregistrées avant) ferme chaque jour de `startTime` à `endTime`. La lecture des réglages renvoie le mode.
- **De nouveaux champs dans les réponses de l'API et du MCP** — Chaque ligne d'une réservation porte `tulipInsured` : `true` ou `false` quand la ligne a été choisie à part, `null` quand elle suit la réservation ; `insuredProductIds` laisse désormais de côté un produit dont aucune ligne n'est assurée. La liste des réservations renvoie `depositStatus`, `depositAuthorizationExpiresAt` et les `images` du produit de chaque ligne, et le calendrier renvoie `pickupLocationSnapshot` et `returnLocationSnapshot`. La liste des produits renvoie `unitsInService` et `otherCategories`, et `products_duplicate` (`POST /products/{id}/duplicate`) accepte un `name` facultatif pour la copie.

### ✨ Nouveautés

- **Demander une intégration que Louez n'a pas encore**

  En bas de la liste des intégrations, ou quand votre recherche ne trouve rien, dites-nous quel outil vous utilisez et comment : la demande arrive à l'équipe Louez, et la réponse revient sur votre email. Là où la facturation électronique n'est pas encore ouverte à votre boutique, un clic suffit pour la demander.

  Auto-hébergement : la tuile de demande est masquée sur les instances que Louez n'héberge pas, puisqu'elle écrit à l'équipe Louez.

- **N'assurer que certains articles d'une réservation avec Tulip**

  Si vous proposez l'assurance Tulip en option, choisissez-la ligne par ligne quand vous créez ou modifiez une réservation : assurez tout, ou seulement certains articles. La fiche de réservation, le contrat et l'espace de votre client indiquent les articles couverts. Les réservations faites avant se lisent comme avant.

- **Voir l'email que recevra votre client avant de l'envoyer**

  Quand vous refusez une demande, demandez un paiement, enregistrez un retour partiel ou modifiez une réservation, « Voir l'email » montre l'email que recevra votre client, avant de l'envoyer.

- **Tester votre conseiller en ligne avant vos clients**

  Dans les réglages du conseiller en ligne, « Tester le conseiller » l'ouvre tel que vos clients le voient, aux couleurs de votre boutique, et il répond avec les réglages que vous êtes en train de modifier, même avant de les enregistrer. Rien n'est conservé : le fermer ou recommencer ne laisse aucune conversation dans la liste de vos clients. Chaque boutique peut l'essayer jusqu'à 50 fois par jour.

### 🚀 Améliorations

- **Un tableau de bord plus calme, de l'accueil aux réglages**

  Le tableau de bord change d'apparence : des pages plus légères, une seule façon d'afficher les listes, les tableaux et les pages vides, et les mêmes chiffres partout. Les réservations, les clients, les produits, les analyses, l'assistant, votre équipe et tous les réglages ont été redessinés. La fiche de préparation s'imprime désormais comme une liste à cocher, avec une case par exemplaire et des lignes à signer à la préparation et au retour. La comparaison d'un état des lieux de départ et de retour montre ce qui a changé côte à côte, et les relevés de facturation s'ouvrent dans un panneau depuis vos réglages de facturation.

- **Un démarrage guidé pour une nouvelle boutique**

  La connexion et la création de boutique ont été redessinées : un aperçu en direct de votre boutique pendant que vous choisissez son nom, son logo et sa couleur, un seul choix clair pour les paiements, et un moment qui ouvre votre boutique une fois prête. Une nouvelle boutique retrouve ensuite ses premières étapes dans le menu latéral tant qu'elle n'est pas configurée, et l'accueil propose une chose à la fois. Les fonctionnalités optionnelles (le booster d'avis, la facturation électronique, le conseiller en ligne et l'agent vocal) s'ouvrent sur une page qui explique ce qu'elles font avant que vous les activiez.

- **Une nouvelle réservation suit l'ordre Quand, Quoi, Pour qui**

  La page Nouvelle réservation commence par les dates, puis les produits, puis le client. Des durées rapides fixent une demi-journée, un jour, deux jours ou une semaine en un clic. Quand une adresse est au-delà de votre zone de livraison, « Livrer quand même » vous laisse l'accepter avec les frais que vous fixez, et sous un bouton désactivé la page indique ce qui manque encore.

- **Fermer votre boutique d'un seul tenant ou quelques heures chaque jour**

  Une fermeture avec horaires sur plusieurs jours est désormais soit continue, de l'heure du premier jour à celle du dernier, soit sur les mêmes heures chaque jour de la période. Votre boutique en ligne, le calendrier de la marketplace, les horaires affichés aux clients et l'assistant téléphonique suivent tous le mode choisi. Les fermetures enregistrées avant continuent de fermer les mêmes heures chaque jour.

- **Créer un produit sur une seule page, et le modifier sur place**

  Un nouveau produit se crée sur une seule page, avec les photos, le nom, les catégories, le prix, la caution et le stock sous les yeux, et une aide à côté de chaque section. Le bouton Modèles règle le prix et le stock pour cinq cas courants : des vélos, des exemplaires numérotés, un forfait, une prestation et un consommable. Un produit existant se modifie directement dans ses onglets Produit, Tarification, Stock et Accessoires, avec ses chiffres dans l'en-tête et son historique dans son propre onglet. Faites glisser les lignes de la liste des produits pour changer leur ordre.

- **Les rappels indiquent où se passent chaque retrait et chaque retour**

  Les rappels de retrait et de retour, les vôtres comme ceux de vos clients, et votre programme du jour indiquent désormais le lieu : l'adresse du client pour une livraison ou une récupération, ou celui de vos lieux où il se rend.

- **Voir d'un coup d'œil quels canaux de notification vous joignent**

  Les réglages des notifications s'ouvrent sur vos quatre canaux, email, SMS, Discord et push, chacun indiquant s'il vous joint et ce qu'il reste à faire. Le push s'active pour cet appareil directement depuis sa carte, qui propose d'abord d'installer l'application quand votre téléphone en a besoin.

- **Partager votre boutique depuis une seule fenêtre**

  « Partager ma boutique » ouvre la même fenêtre depuis l'en-tête, le sélecteur de boutique et l'accueil, avec les canaux de partage, un message modifiable et un QR code aux couleurs de votre boutique, toujours visible.

- **Se connecter avec sa clé d'accès directement depuis le champ email**

  Sur la page de connexion, cliquez dans le champ email et votre navigateur propose vos clés d'accès Louez dans ses suggestions : choisissez-en une et vous êtes connecté, sans rien saisir. « Utiliser une clé d'accès » ouvre toujours la fenêtre des clés d'accès du navigateur, et la page de connexion signale désormais la méthode utilisée en dernier sur ce navigateur avec un badge « Dernière utilisée ». La création d'une boutique a sa propre page, depuis « Créer ma boutique », et si Google refuse une connexion, la raison s'affiche sur la page d'où vous veniez. Le tableau de bord ne vous invite plus à créer une clé d'accès : ajoutez-en une depuis Mon compte, dans Connexion et sécurité.

- **Le tableau de bord s'adapte à votre téléphone**

  Sur téléphone, une barre en bas de l'écran donne l'Accueil, les Réservations avec leurs demandes en attente, les Clients et le Menu. Son bouton « + » crée une réservation, un produit ou un client, et les notifications s'ouvrent depuis le bas de l'écran. Les listes deviennent des cartes, et les réglages s'ouvrent sur la liste de leurs pages.

- **Vos emails changent d'apparence**

  Les emails que reçoivent vos clients ressemblent désormais à votre boutique en ligne : leur statut en haut, les dates côte à côte, une photo de chaque article, et votre adresse et vos coordonnées en bas. Les emails que Louez vous envoie portent le logo de Louez, et chaque email est accompagné d'une version texte.

- **Votre boutique en ligne, peaufinée**

  Une boutique qui n'a jamais choisi de mise en page d'en-tête affiche désormais sa photo à côté du texte. Le texte de vos boutons est choisi pour rester lisible sur votre couleur, dans la boutique, les emails et les PDF. La page de confirmation ne parle de livraison que s'il y en a une, et d'email que si votre boutique l'envoie. Sur petit écran, la recherche avec dates reste utilisable et le calendrier garde ses sept jours, dans la langue du visiteur. Dans l'éditeur de la boutique, « Retour » ramène à la page du tableau de bord d'où vous l'avez ouvert.

### 🔁 Changements

- **Les formules de Louez Cloud sont redessinées**

  Sur Louez Cloud, la page Abonnement montre ce que comprend chaque formule. Toutes ont les produits et les clients illimités, les paiements en ligne, le conseiller en ligne, vos avis Google sur votre boutique et l'API. Pro ajoute le domaine personnalisé et les demandes d'avis envoyées automatiquement après chaque retour. Ultra ajoute l'agent vocal IA, la marque blanche et la vue multi-boutiques. Les recharges SMS coûtent 0,12 € par SMS à l'usage et en Pro, et 0,07 € en Ultra. Quand vous atteignez une limite, le bouton vous mène au forfait qui la lève. Sur une formule sans agent vocal IA, l'agent ne répond plus aux appels, et votre numéro reste réservé sans être facturé.

  Auto-hébergement : rien de tout cela ne s'applique. Sans facturation Louez, chaque boutique garde toutes les fonctionnalités, sans limite ni incitation à changer de formule.

- **L'assistant IA s'ouvre à côté de la page, avec ⌘J**

  L'assistant IA du tableau de bord s'ouvre désormais dans un panneau à côté de la page où vous êtes, avec ⌘J sur Mac ou Ctrl+J sur PC, au lieu de ⌘⇧K. Quand une limite de formule l'arrête, son bouton mène au forfait qui la lève, et une question posée à nouveau n'est plus enregistrée deux fois.

- **reeent a sa nouvelle apparence dans Louez**

  La carte reeent dans Réglages → Canaux de vente et la page Se faire connaître affichent le nouveau logo de reeent. En venant de reeent (`/login?from=reeent`), la page de connexion affiche « Bienvenue sur reeent × Louez » avec les deux logos et les trois étapes pour être référencé sur reeent : créer votre compte Louez, terminer la checklist, passer en ligne sur reeent. Avec la facturation de la plateforme activée, elle affiche aussi l'offre de lancement reeent et le nombre de places restantes ; sans elle, l'offre n'apparaît pas.

### 🩹 Corrections

- **Les notes d'un client s'enregistrent seules**

  Les notes d'un client s'enregistrent même quand le reste de sa fiche est incomplet, et quitter une note ou un formulaire avec des modifications non enregistrées demande désormais confirmation.

- **L'analyse des ventes montre la période exacte**

  Sous la courbe des ventes, la période commence et finit aux dates exactes dans le fuseau horaire de votre boutique, et les grands nombres se lisent avec un séparateur de milliers normal.

- **La connexion et l'inscription suivent votre langue**

  Les pages de connexion et d'inscription s'ouvrent désormais dans la langue du lien suivi, puis dans celle de votre navigateur, puis en français. Un ancien cookie ne prend plus le dessus sur ce choix, et suivre un lien ne change jamais la langue de votre tableau de bord. Quitter la démo garde aussi sa langue.

- **Votre message personnalisé accompagne chaque email client**

  L'objet et le message que vous écrivez dans un modèle de notification partent désormais aussi avec les devis, les devis acceptés, les demandes de paiement, les demandes de caution et les demandes d'avis. Un objet de rappel personnalisé affiche le numéro de la réservation au lieu de `{number}`.

---

## [2.4.0] - 11 décembre 2026

### 🐳 Auto-hébergement : à lire avant la mise à jour

- **49 migrations appliquées automatiquement au démarrage** — De `0079_passkeys` à `0127_deposit_return_deadline`. L'image Docker les applique quand elle démarre ; `docker compose pull && docker compose up -d` met à niveau la stack fournie. Parmi elles : `0079_passkeys` (clés d'accès), `0080_gpt_live_voice` (agent vocal), `0081_pricing_version` (version des tarifs des abonnements), `0084_reservation_status_quote_declined` (statuts de devis sur les installations neuves), `0120` (`users.must_change_password`), `0121` (`products.delivery_mode`), `0124_reservation_archive` (archive des réservations), `0125` (retours partiels : tables `reservation_item_returns` et `reservation_item_return_units`) et `0127` (délai de restitution des cautions, une colonne sur `stores`).
- **Agent vocal : mise à jour vers OpenAI GPT-Live** — Mettre à jour ensemble l'application et le relais vocal, appliquer `0080_gpt_live_voice` après `0079_passkeys` et configurer la clé OpenAI sur le relais. L'ancienne configuration vocale ConversationRelay/Gather, ElevenLabs et Deepgram est remplacée. Suivre le [guide de migration vocale](docs/ai-phone-receptionist.md) avant le déploiement.
- **Clés d'accès (passkeys)** — La migration `0079_passkeys` ajoute la table des passkeys et élargit `verification.value` en `text`, en conservant les données existantes ; les installations Docker l'appliquent au démarrage. `AUTH_URL` doit correspondre à l'origine publique de l'espace de gestion, en HTTPS (localhost est accepté en développement) ; aucune nouvelle variable d'environnement n'est nécessaire. Voir les [notes de déploiement et de sécurité](docs/architecture/passkeys.md).
- **Facturation Louez désactivée par défaut** — Sans `LOUEZ_BILLING=cloud`, rien n'est facturé aux boutiques auto-hébergées, mono ou multi-boutique : aucune ligne d'abonnement ou de frais, aucune facture de fin de mois, aucune récompense de parrainage, aucun frais Stripe Connect sur les paiements des réservations (les paiements des clients arrivent en entier à la boutique), aucun quota SMS ou crédits IA, et les achats de la plateforme (abonnement, recharges SMS et IA) sont refusés. Les lignes écrites par une version précédente sont conservées mais ne servent plus : les frais enregistrés avant la mise à jour ne seront jamais facturés, et un abonnement déjà en cours sur votre compte Stripe continue de se renouveler tant que vous ne l'annulez pas. `PAYG_DEFAULT_PRICING` est supprimée ; `PAYG_FREE_RESERVATIONS` ne vaut plus que pour les boutiques créées ensuite. La migration `0081_pricing_version` renseigne `subscriptions.pricing_version` sur les abonnements existants où il est vide et où `pay_as_you_go_config` est défini ; elle ne lit ni `LOUEZ_BILLING` ni aucune autre variable, et ne change aucun prix.
- **Louez Cloud uniquement** — Définir `LOUEZ_BILLING=cloud` avant le déploiement. `0081_pricing_version` ne renseigne `pricing_version` que sur les abonnements qui ont déjà un `pay_as_you_go_config`, quelle que soit la valeur de `LOUEZ_BILLING` : les autres restent sans version. Vérifier avec l'audit en lecture seule (`pnpm payg:audit-pricing`) qu'aucune ligne n'a de configuration vide et qu'aucune boutique n'en manque. Au démarrage, l'application journalise une erreur si `LOUEZ_BILLING` vaut autre chose que `off` ou `cloud`, ou si `LOUEZ_MODE=platform` et `STRIPE_PRICE_PRO_MONTHLY` sont définies sans `LOUEZ_BILLING`. `LOUEZ_HOSTED_BY=lumycloud` fait apparaître LumyCloud comme hébergeur dans les mentions légales.
- **Paiements en ligne** — Ils ne demandent plus que `STRIPE_SECRET_KEY` et `STRIPE_CONNECT_WEBHOOK_SECRET`, sans prix d'abonnement. Le `docker-compose.yml` fourni transmet désormais `STRIPE_CONNECT_WEBHOOK_SECRET` à l'application : renseigner les deux dans `.env` puis lancer `docker compose up -d` active les paiements. L'assistant IA du tableau de bord fonctionne pour toutes les boutiques dès qu'une clé de fournisseur IA est définie.
- **Instance de préproduction hors des moteurs de recherche** — `LOUEZ_SEARCH_INDEXING=off` sur une instance de test ou de préproduction la retire des moteurs de recherche (`noindex, nofollow`, robots.txt qui interdit tout le site, sitemap vide). Lue à l'exécution : l'image publiée n'a pas besoin d'être reconstruite. Ne jamais la définir sur une instance qui sert de vraies boutiques.
- **Mot de passe temporaire** — Pour remettre à quelqu'un un compte avec un mot de passe choisi par vous, donner ce mot de passe au compte, puis passer `users.must_change_password` à true, par exemple `UPDATE users SET must_change_password = true WHERE email = 'person@example.com';`. Aucun écran ni appel API ne peut le faire.
- **Corrigé sans action de votre part** — Disponibilités justes sur un serveur qui n'est pas en UTC (l'image Docker, en UTC, n'était pas concernée) ; enregistrement des photos d'inspection et de la photo de profil sur une installation qui sert ses fichiers elle-même (`S3_PUBLIC_URL=/files`) ; devis utilisables sur une installation neuve. Les instances auto-hébergées gardent leur mention « Propulsé par Louez.io ».
- **Intégrations** — Enregistrer un paiement ou une restitution de caution, supprimer un paiement, retirer un membre, annuler une invitation ou confirmer au-delà du stock ou du délai entre deux locations répond désormais `APPROVAL_REQUIRED` (HTTP 412) au lieu de `CONFIRMATION_REQUIRED`, et un jeton émis pour ces actions avant cette version ne fonctionne plus. L'API refuse aussi un corps qui n'est pas du JSON (`415`) et un identifiant différent entre l'adresse et le corps (`PATH_PARAMETER_CONFLICT`), et répond `OPERATION_OUTCOME_UNKNOWN` quand elle ne sait pas comment s'est terminée une écriture rejouée avec la même clé d'idempotence. Détails plus bas.

### 🤖 API et agents

- **Créer une réservation depuis l'API ou un assistant** — `POST /reservations` et l'outil `reservations_create` créent un devis ou une réservation confirmée de produits du catalogue, retirés en boutique. Les prix sont ceux que le paiement de la boutique en ligne appliquerait au même panier, le stock est vérifié comme à une confirmation, réserver au-delà du stock ou du délai entre deux locations demande l'accord du titulaire du compte dans Louez, et une clé d'idempotence est exigée pour qu'une nouvelle tentative ne réserve jamais deux fois. Les lignes libres, les prix saisis, les remises, la livraison et l'assurance restent dans le tableau de bord.

### 📞 Agent vocal

- **Audio en direct** — L'agent transmet désormais l'audio Twilio à OpenAI GPT-Live, avec le contexte de la boutique, le choix des voix et des aperçus adaptés à la langue. Les outils métier restent dans le backend de l'application.
- **Fiabilité des appels** — Ajout de sessions authentifiées, de la gestion des interruptions, d'outils de réservation idempotents et du rapprochement de la consommation.

### 🔐 Compte de gestion

- **Connexion par clé d'accès** — Les utilisateurs de l'espace de gestion peuvent créer une passkey après une connexion Google ou email, ou depuis les paramètres de leur compte. Les navigateurs compatibles affichent une invitation discrète et privilégient les passkeys aux connexions suivantes après leur création ou leur utilisation. Les méthodes de connexion existantes restent disponibles ; les comptes clients des boutiques sont inchangés.
- **Gestion sécurisée des clés** — L'ajout et la suppression exigent une connexion récente. WebAuthn vérifie l'origine, le challenge, la signature et la vérification de l'utilisateur sur son appareil ; seules les données publiques des clés sont conservées. Les widgets d'assistance masqués ne bloquent plus l'invitation.

### ✨ Nouveautés

- **Une instance de préproduction peut rester hors des résultats de recherche**

  Auto-hébergement : définissez `LOUEZ_SEARCH_INDEXING=off` sur une instance de préproduction ou de test pour la tenir à l'écart des moteurs de recherche. Chaque page répond alors `noindex, nofollow`, dans sa balise meta robots et dans un en-tête `X-Robots-Tag`, robots.txt interdit tout le site et ne cite aucun sitemap, et le sitemap est vide. Sans la variable, ou avec `LOUEZ_SEARCH_INDEXING=on`, rien ne change et vos boutiques restent indexables. Elle est lue à l'exécution du serveur : l'image publiée n'a pas besoin d'être reconstruite. Ne la définissez jamais sur une instance qui sert de vraies boutiques.

- **Un compte qui reçoit un mot de passe temporaire choisit d'abord le sien**

  Un compte peut être marqué pour changer de mot de passe à la prochaine connexion. Connectée avec ce mot de passe temporaire, la personne arrive sur une page qui le lui redemande avec un nouveau mot de passe, et n'accède à rien d'autre tant qu'il n'est pas enregistré : le tableau de bord, la prise en main, l'API et les actions du tableau de bord refusent la session en attendant, et l'enregistrement déconnecte tous les autres appareils. Réutiliser le mot de passe temporaire est refusé. Se connecter plutôt avec un code ou un lien reçu par email, avec Google ou avec une passkey ouvre directement le compte et supprime le mot de passe temporaire, tout comme une réinitialisation par code email : plus personne ne peut s'en servir ensuite, et un mot de passe peut être redéfini plus tard depuis la page du compte. Les clés API et les connexions OAuth ne sont pas concernées.

  Auto-hébergement : la migration `0120` ajoute `users.must_change_password`, à false pour tous les comptes existants. Pour remettre à quelqu'un un compte avec un mot de passe que vous avez choisi, donnez ce mot de passe au compte, puis passez la colonne à true, par exemple `UPDATE users SET must_change_password = true WHERE email = 'person@example.com';`. Aucun écran de connexion ni appel API ne peut la modifier.

- **Archiver les réservations terminées pour garder une liste du jour lisible**

  Une réservation terminée, annulée, refusée ou déclinée peut désormais être archivée depuis sa page. Elle quitte la liste des réservations du jour, le calendrier, le planning et les frises des produits, et rejoint la nouvelle page Archives (le bouton d'archive dans l'en-tête des Réservations). Vous pouvez y chercher par numéro de réservation ou nom de client et filtrer par année de début de location, sur ordinateur comme sur téléphone.

  L'archivage ne change rien d'autre : la réservation garde son statut, ses montants, ses paiements, son solde, sa caution, ses remboursements, ses documents et son historique, et reste sur la fiche du client, dans les exports, les factures, les statistiques et l'API. Son contrat se télécharge tel qu'il a été enregistré. La page de la réservation indique quand elle a été archivée, et Restaurer la remet à sa place.

  Une réservation ne peut pas être archivée tant qu'une question d'argent reste ouverte : une location pas entièrement payée, une demande de paiement non réglée, une caution encore détenue, une autorisation de carte non soldée ou que le client peut encore confirmer, ou un remboursement en cours, y compris un remboursement fait directement dans Stripe. Le bouton Archiver reste alors désactivé et indique pourquoi. Tant qu'une réservation est archivée, son argent reste en l'état : impossible de lui envoyer une demande de paiement, d'encaisser un paiement, une caution ou une empreinte bancaire, de la rembourser ou de supprimer ses paiements, et le lien de caution du client ne s'ouvre plus. Restaurez-la d'abord. Un remboursement fait directement dans Stripe est tout de même enregistré.

  Pour une intégration, `POST /reservations/{id}/archive` et `POST /reservations/{id}/restore` (MCP : `reservations_archive`, `reservations_restore`) archivent et restaurent une réservation, et `GET /reservations` accepte `archived` (`include` par défaut, `exclude` ou `only`) et `year`. `GET /reservations/archive/years` (MCP : `reservations_list_archive_years`) donne les années présentes dans l'archive, et `GET /reservations/{id}` donne `archivedAt` et `archiveBlockers`. Archiver demande une clé qui peut lire les paiements. Le calendrier et le planning laissent de côté les réservations archivées.

  Auto-hébergement : la migration qui ajoute l'archive s'exécute au démarrage de l'image.

- **Demander aux clients les informations dont vos locations ont besoin**

  Ajoutez vos propres questions à la fiche client, comme un numéro de permis, une pointure ou un contact d'urgence, ou partez d'un modèle prêt à l'emploi. Choisissez celles auxquelles les clients répondent au moment de commander, si elles sont obligatoires, et pour quels produits : une question sur le skieur peut être posée une fois par paire de skis louée. Les réponses sensibles restent masquées par défaut sur la fiche client et hors des exports.

- **Être trouvé par les assistants IA**

  ChatGPT, Claude, Perplexity et Gemini ont désormais une image claire de votre boutique. Votre boutique en ligne publie une page llms.txt, dans la langue de votre boutique : qui vous êtes, où vous êtes, vos horaires, comment se passent la réservation, la caution, le retrait et la livraison, et chaque produit avec son tarif pour chaque durée de location, avec un lien vers sa page. Les pages produits décrivent chacun de leurs tarifs aux moteurs de recherche et aux assistants, et indiquent quand une caution s'applique. Une nouvelle entrée « Se faire connaître », toujours présente dans le menu latéral, regroupe « Premiers clients » et « Être trouvé par les IA ». La page IA montre ce qui manque encore à un assistant pour vous recommander (une description, votre adresse, vos horaires, des produits avec photo et prix), avec un bouton pour corriger chaque point, et ce que les assistants vous ont apporté sur 28 jours. Dans Statistiques, une nouvelle vue « Assistants IA » montre, pour la période choisie, les visites venues de ChatGPT, Perplexity, Claude, Gemini, Copilot et d'autres, leur part dans l'ensemble de vos visites, les réservations faites pendant ces visites et la fréquence à laquelle leurs robots lisent votre boutique, assistant par assistant. Se faire connaître garde un court résumé que vous pouvez replier, sans jamais le perdre.

  Les visites des pages produits comptent désormais dans votre trafic : avant, une page produit atteinte par son adresse lisible n'était pas enregistrée.

- **Construire sur Louez avec la référence publique de l'API, en bêta**

  La référence de l'API REST est désormais publique à l'adresse `/api/v1/docs` de votre Louez, avec son document OpenAPI à `/api/v1/openapi.json` : chaque opération de l'API, ce qu'elle reçoit et ce qu'elle répond, et comment se connecter avec une clé API créée dans Paramètres > Intégrations > MCP. La page API REST de votre tableau de bord y renvoie. L'API est en bêta, ses opérations peuvent donc encore changer ; chaque changement est annoncé dans ce changelog.

- **Choisir comment chaque produit est remis**

  Activez « Personnaliser par produit » dans Paramètres > Livraison (visible une fois la livraison activée, désactivé par défaut), et chaque produit a son propre mode de retrait et de livraison, dans la section « Retrait et livraison » du formulaire produit : le réglage de votre boutique (par défaut), retrait uniquement, livraison obligatoire, ou au choix du client. Jusque-là, et tant que la livraison est désactivée, chaque produit suit vos réglages de livraison et le formulaire produit n'affiche pas cette section. Si vous la désactivez plus tard, les modes choisis sont conservés et s'appliquent à nouveau quand vous la réactivez. Un produit qui a son propre mode affiche « Retrait uniquement » ou « Livraison obligatoire » sur sa page, sur sa carte et dans le panier. Un produit en retrait uniquement est retiré même si votre boutique livre toutes les réservations ; un produit en livraison obligatoire est livré et récupéré, jamais retiré.

  Une réservation ne peut pas contenir à la fois un produit en retrait uniquement et un produit en livraison obligatoire : le panier et la commande les nomment et demandent au client de faire deux réservations. La même règle s'applique aux réservations que vous créez ou modifiez dans le tableau de bord et à celles que crée un assistant ou l'API. Un produit en livraison obligatoire ne peut pas être réservé tant que l'adresse de votre boutique n'est pas placée sur la carte : le formulaire produit, le panier et votre liste de lancement le signalent.

  Le minimum de commande pour la livraison ne s'applique plus qu'à une livraison choisie par le client : une commande qui doit être livrée, par le réglage de votre boutique ou par ses produits, n'est jamais refusée pour son montant. Dans une boutique qui livre toutes les réservations, une réservation créée à la main demande désormais aussi l'adresse de récupération, comme la commande en ligne l'a toujours fait.

  Auto-hébergement : la migration 0121 ajoute la colonne `delivery_mode` aux produits, réglée sur le réglage de la boutique pour chaque produit existant. L'image l'applique au démarrage.

- **Trouver vos premiers clients avec « Se faire connaître »**

  Une nouvelle page, Se faire connaître, vous guide dans trois gestes qui amènent les premières réservations : envoyer votre boutique ou l'un de ses produits aux personnes qui vous connaissent (WhatsApp, SMS, email, Facebook, ou un lien à copier), enregistrer une affiche avec QR code pour votre comptoir ou votre vitrine, et ajouter votre lien de réservation à votre fiche Google Business Profile. Marquez chaque étape comme faite, ou « pas pour moi » quand elle ne convient pas à votre activité. La page compte les visites apportées par vos liens partagés et votre QR code sur les 28 derniers jours, canal par canal. Votre page d'accueil affiche l'étape suivante jusqu'à ce que vous ayez terminé ou que vous la masquiez, et le bouton Partager de la carte de votre boutique utilise désormais les mêmes liens.

- **Masquer votre boutique des moteurs de recherche**

  Un nouvel interrupteur dans Boutique en ligne → Référencement, « Ne pas apparaître dans les moteurs de recherche », demande aux moteurs de recherche et aux assistants IA de ne pas indexer votre boutique : chaque page indique noindex, robots.txt interdit tout le site, le sitemap est vide et llms.txt n'est plus servi. Une boutique masquée reste aussi hors de la place de marché reeent, et en est retirée si elle y figurait ; pour y être publiée à nouveau, autorisez d'abord l'indexation. Toute personne qui a le lien peut toujours ouvrir la boutique et réserver. Une boutique créée par l'API peut démarrer masquée avec `allowSearchIndexing: false`, pour un brouillon ou une boutique de test.

- **Être prévenu quand un client confirme ou annule une réservation**

  Quand un client accepte ou refuse votre devis, ou annule sa demande depuis votre boutique en ligne, vous recevez désormais un email avec la réservation et ses dates. Vos propres changements depuis le tableau de bord ne vous envoient rien. Désactivez-le dans Paramètres → Notifications, sur les lignes réservation confirmée et annulée.

- **Être prévenu quand un client conteste un paiement**

  Quand un client conteste un paiement auprès de sa banque, vous recevez un email avec la réservation et le montant contesté, pour pouvoir répondre dans Stripe avant l'échéance. Dans Paramètres → Notifications, vous pouvez aussi le recevoir par SMS ou sur Discord, ou le désactiver.

- **Être prévenu quand une caution n'est pas rendue à temps**

  Dans Paramètres → Règles de réservation, vous pouvez désormais fixer le nombre de jours dont vous disposez pour rendre une caution après le retour d'une location. Le réglage reste désactivé tant que vous ne l'activez pas. Une réservation rendue montre alors où en est sa caution : ce que vous avez encaissé en espèces, par virement ou en capturant une empreinte bancaire, ce que vous avez retenu pour des dommages, ce que vous avez déjà rendu, et ce qu'il reste à rendre et avant quand. Passé ce délai, la caution apparaît dans « À vérifier » avec le montant encore dû. Une empreinte que vous avez capturée est aussi de l'argent à rendre, sauf si vous enregistrez les dommages qu'elle couvre ou la remboursez ; une empreinte jamais capturée n'est pas de l'argent à rendre et n'y apparaît donc jamais. Les jours sont comptés sur le calendrier de votre boutique, dans son fuseau horaire.

  Louez ne rembourse jamais personne et n'enregistre jamais de restitution de lui-même : une fois la caution rendue, enregistrez-le sur la réservation. Une restitution de caution peut désormais rendre de l'argent capturé sur une empreinte bancaire, et une capture remboursée par Stripe ne vous empêche plus d'enregistrer la restitution d'une caution prise en espèces. Votre assistant et vos scripts lisent le même suivi : `payments_list_overdue_deposit_returns` et `GET /payments/deposit-returns/overdue` listent les cautions en retard, `reservations_get` montre celle de chaque réservation, et la boîte de réception les donne sous `deposit_return_overdue`. Désactiver le délai masque le suivi et ses alertes ; rien n'est supprimé.

  Auto-hébergement : la mise à jour ajoute une colonne à la table des boutiques (migration 0127), appliquée au démarrage.

- **Savoir quels clients ont signé leur contrat, et faire signer les autres**

  Chaque réservation indique désormais si le client a signé le contrat de location, quand et comment. Un contrat que vous confirmez n'est plus compté comme signé par le client. Les clients signent en réservant en ligne, sur la page de paiement ou depuis le lien de leurs emails, ou en boutique en traçant leur signature sur votre appareil. Dans vos réglages de réservation, choisissez si un retrait sans signature est autorisé, déclenche un avertissement ou est bloqué jusqu'à la signature du client.

- **Passer à votre propre compte Stripe sans interrompre vos paiements**

  Si votre boutique encaisse sur un compte Stripe géré par la plateforme, comme un compte Express, vous pouvez désormais passer à votre propre compte Stripe depuis Paramètres → Paiements. Vous obtenez votre propre tableau de bord Stripe complet, et les remboursements de vos nouveaux paiements ne sont plus bloqués lorsqu'ils dépassent votre solde disponible. Votre compte actuel continue d'encaisser pendant votre inscription chez Stripe, rien ne change donc pour vos clients ; Stripe vous demande de vérifier votre identité et votre compte bancaire. Vous pouvez reprendre l'inscription plus tard ou annuler le changement, et votre compte actuel continue comme avant. Si Stripe a terminé le changement juste avant votre annulation, la page vous le dit.

  Dès que Stripe autorise votre nouveau compte à encaisser, vos nouveaux paiements y arrivent, et le propriétaire de la boutique reçoit un email. Stripe retient le premier versement d'un nouveau compte pendant un certain temps ; la date figure dans votre tableau de bord Stripe. L'accueil du tableau de bord propose aussi le changement dans un bandeau que vous pouvez masquer pendant 30 jours, et un remboursement bloqué par votre solde y renvoie. Seuls les membres qui gèrent les paramètres de la boutique voient ces propositions.

  Les paiements encaissés sur votre ancien compte y restent, tout comme leurs remboursements, empreintes et litiges. Dans l'historique des paiements d'une réservation, ils portent un badge « Ancien compte Stripe » et s'ouvrent dans votre ancien espace Stripe. Paramètres → Paiements montre votre ancien compte, avec son solde disponible et en attente et un lien vers son espace Stripe, tant qu'il y reste de l'argent ou des remboursements, empreintes ou litiges ouverts. Quand d'autres boutiques que vous ne gérez pas utilisent encore ce compte, son solde et son espace Stripe ne sont montrés qu'aux membres qui les gèrent toutes, et il en va de même pour un compte que votre boutique partage encore avec d'autres ; les remboursements des paiements de votre boutique fonctionnent toujours depuis leurs réservations.

- **Liens partenaires**

  Les campings, hôtels et offices de tourisme qui vous envoient déjà des clients peuvent désormais toucher une commission. Dans Se faire connaître → Partenaires, ajoutez un partenaire avec un pourcentage de la location ou un montant fixe par réservation, et donnez-lui son lien, une affiche QR à vos couleurs et avec votre logo à imprimer pour son accueil, ou un message prêt à envoyer par email ou WhatsApp. Un client qui arrive par le lien et réserve dans les 30 jours est attribué automatiquement à ce partenaire ; vous choisissez combien de temps un lien compte, de 7 à 90 jours. Les clients recommandés de bouche à oreille peuvent saisir le code du partenaire au moment de commander, et vous pouvez leur offrir l'un de vos codes promo, appliqué automatiquement. Vous pouvez aussi attribuer un partenaire à une réservation que vous créez vous-même, ou le changer sur la page de n'importe quelle réservation. Chaque partenaire a un relevé mensuel : ce qui est dû une fois la location terminée, ce qui arrive, ce que vous avez marqué comme payé et ce qui reste, avec un export CSV, et vous pouvez ajuster une commission après un remboursement partiel, en indiquant la raison. Vos partenaires ont leur propre espace aux couleurs de votre boutique, avec votre logo et votre photo d'accueil, sans compte : ce qu'ils vont recevoir, ce qui arrive et ce qui leur a été versé, leurs réservations récentes, leur lien et leur affiche, et des notifications par email à chaque nouvelle réservation, à chaque paiement et pour le relevé mensuel. Ils ne voient jamais rien de vos clients. Quand un mois se termine avec des commissions à payer, cela apparaît dans les points à regarder. Vous payez vos partenaires vous-même ; aucun argent ne passe par Louez. Les assistants IA connectés à votre boutique peuvent lire vos partenaires et leurs relevés.

- **Imprimer une fiche de préparation pour chaque réservation**

  Le menu de la page d'une réservation ouvre désormais sa fiche de préparation, à la place de l'impression de la page elle-même : une page conçue pour le papier, dans un nouvel onglet, avec son propre bouton Imprimer. Elle donne les heures de remise et de retour dans le fuseau horaire de votre boutique et leur lieu, le client et ses coordonnées, chaque article avec ses options et sa quantité, les unités affectées et le nombre restant à affecter, les accessoires qui l'accompagnent et ceux, obligatoires, qui manquent à la réservation, ce qui a été relevé pour chaque unité louée, et les notes de votre équipe séparées de celles du client. Une case à côté de chaque article permet à votre équipe de le cocher une fois prêt. Les champs que vous marquez comme sensibles, comme le numéro d'une pièce d'identité, ne figurent jamais sur la fiche.

  La même fiche est disponible dans l'API (`GET /api/v1/reservations/{id}/preparation-sheet`) et pour les assistants connectés (`reservations_get_preparation_sheet`), avec le lien vers sa page imprimable. Une clé qui ne peut pas lire les clients l'obtient sans les coordonnées du client, les adresses et les notes.

- **Enregistrer un remboursement fait à la main par un assistant ou l'API**

  Votre assistant (avec `record_refund`) et vos scripts (avec `POST /payments/{paymentId}/refund-records`) peuvent désormais enregistrer un remboursement déjà fait hors de Louez, en espèces, sur votre terminal de paiement, par virement, par chèque ou autrement, sur un paiement encaissé à la main. Chacun attend votre accord sur une page Louez, qui montre le remboursement, le paiement qu'il rembourse, ce qui a déjà été remboursé et ce qui reste remboursable, dans la devise du paiement. Louez ne fait que l'enregistrer : aucun argent ne bouge. Si vous émettez des factures, son avoir est émis une seule fois, même si la facturation échoue un instant : Louez réessaie de lui-même.

  Les remboursements partiels peuvent se succéder jusqu'au montant du paiement, dans sa devise et à sa précision : pas de décimales en yens. Deux remboursements envoyés au même moment ne peuvent jamais rendre à eux deux plus que le paiement, et un remboursement enregistré après votre accord met fin à cet accord. La fenêtre de remboursement du tableau de bord applique les mêmes règles et refuse désormais aussi un paiement encaissé en ligne par Stripe. Un paiement en ligne se rembourse par Stripe, avec `refund_payment`.

- **Enregistrer les articles rendus avant les autres**

  Quand un client rapporte une partie d'une location en cours avant la fin, enregistrez-le depuis la page de la réservation avec « Retour partiel » : choisissez une à une les unités revenues, et une quantité pour le reste de chaque ligne, plusieurs lignes à la fois. Ce qui est revenu redevient disponible pour d'autres réservations dès ce moment, plus votre délai entre deux locations ; ce qui est encore dehors reste réservé jusqu'à la fin. Une unité revenue abîmée peut passer aussitôt en maintenance. Le prix de la location, les totaux et la caution ne changent pas, et « Marquer rendu » clôt toujours la réservation comme avant.

  Chaque ligne montre ce qui est revenu et ce qui est encore dehors, avec chaque retour et son heure. Un retour enregistré par erreur peut être annulé tant que la location est en cours ; si le stock qu'il avait libéré a été réservé depuis, vous en êtes averti et pouvez le garder réservé au-delà de votre stock en connaissance de cause. Déplacer la fin d'une réservation, ou la prolonger, ne vérifie plus que ce qui est encore dehors.

  Votre client reçoit un email par retour, qui liste ce qui est revenu et ce qui est encore dehors, en rappelant que le prix ne change pas et que la caution reste retenue jusqu'au retour complet. Décochez « Notifier le client par email » dans la fenêtre pour ne rien envoyer cette fois-là, ou désactivez l'email « Retour partiel » dans Paramètres > Notifications. Annuler un retour n'envoie rien. Les assistants et l'API enregistrent, listent et annulent les retours avec les mêmes règles (`POST /reservations/{id}/returns`, `GET /reservations/{id}/returns`, `POST /reservations/{id}/returns/{returnId}/cancel`).

  Auto-hébergement : la migration 0125 ajoute les tables `reservation_item_returns` et `reservation_item_return_units` et de nouveaux types d'entrées d'historique. L'image l'applique au démarrage.

- **Enregistrer des paiements et des restitutions de caution par l'API REST**

  Vos scripts et intégrations peuvent désormais enregistrer un paiement sur une réservation, enregistrer une caution rendue et supprimer un paiement par l'API REST, avec une clé API autorisée à modifier les paiements. Chaque action répond d'abord par un aperçu de ce qu'elle va faire et un lien pour le titulaire de la clé, et ne s'exécute qu'une fois qu'il l'a approuvée sur cette page Louez et que vous la renvoyez avec l'accord, quel que soit le réglage de confirmation de la clé. Les outils MCP `record_payment`, `record_deposit_return` et `delete_payment` fonctionnent de la même façon et répondent désormais avec le détail du paiement et un reçu. Renvoyé avec la même clé d'idempotence après son enregistrement, un paiement n'est pas enregistré deux fois : vous recevez la première réponse.

  Deux restitutions de caution enregistrées au même moment par l'opération de restitution (`record_deposit_return`, ou `POST /reservations/{reservationId}/deposit-returns`) ne peuvent plus rendre plus que la caution encaissée : la seconde voit la première et est refusée. L'assistant du tableau de bord refuse désormais un montant négatif pour tout sauf un ajustement, comme les outils MCP le faisaient déjà.

- **Rembourser un paiement en ligne depuis l'historique des paiements de la réservation**

  Vous pouvez désormais rembourser un paiement fait en ligne par votre client sans quitter Louez, même quand le tableau de bord de votre compte Stripe n'a pas de bouton de remboursement. Dans l'historique des paiements d'une réservation, chaque paiement Stripe a un menu « ⋯ » (affiché au survol de la ligne ou au clavier, toujours visible sur téléphone ou tablette) avec deux actions :

  - **Rembourser** : remboursez tout ou partie du paiement, vers la carte ou le moyen qui l'a réglé. Le montant proposé est ce qui reste à rembourser ; vous choisissez un motif (« Demandé par le client » ou « Paiement en double ») et pouvez ajouter une note pour votre équipe. Avant de confirmer, Louez montre la carte créditée, le paiement, ce qui a déjà été remboursé et ce qui restera remboursable après ce remboursement. L'argent sort de votre solde Stripe, et les frais de plateforme prélevés sur cette part vous sont rendus. Aucun message n'est envoyé à votre client, et un avoir est émis quand vous facturez le paiement. Un remboursement est définitif, et un double clic ne rembourse qu'une fois ; pendant l'envoi, la fenêtre reste ouverte. Louez évite aussi un double remboursement depuis un autre onglet, après un rechargement ou par un collègue : tant qu'un remboursement du paiement est en cours de traitement, il le signale au lieu de rembourser à nouveau, et si le même montant a été remboursé dans les 10 dernières minutes, il indique quand et par qui et vous demande de confirmer avant de recommencer.
  - **Voir dans Stripe** ouvre le paiement dans votre tableau de bord Stripe, dans un nouvel onglet, sur le compte Stripe où il a été encaissé. Si votre compte utilise Stripe Express, l'action s'appelle **Ouvrir mon espace Stripe** et ouvre votre tableau de bord Express.

  Rembourser est grisé, avec la raison, tant que le paiement fait l'objet d'un litige ouvert, tant que Stripe ne l'a pas encore réglé, ou si votre rôle ne permet pas de rembourser. L'action n'apparaît pas sur les remboursements, les autorisations de caution, les paiements échoués ni les paiements déjà remboursés en totalité. Après confirmation, la ligne montre le remboursement en cours et se met à jour d'elle-même jusqu'à la confirmation de Stripe, sans recharger la page. Un remboursement qui échoue indique pourquoi sur la ligne, et l'historique de la réservation nomme le membre de l'équipe qui l'a fait.

  Pour une intégration, `POST /payments/{paymentId}/refunds` documente désormais ces deux réponses, `REFUND_ALREADY_IN_PROGRESS` et `REFUND_REPEAT_UNCONFIRMED`, et le champ `confirmRepeat` ; elles valent pour le tableau de bord, le remboursement d'une clé API attendant toujours l'accord d'une personne. `GET /reservations/{id}` (MCP : `reservations_get`) donne désormais le montant, la devise, la date, l'échec éventuel de chaque remboursement et la personne qui l'a fait depuis le tableau de bord (`requestedBy`), et liste les litiges de ses paiements en ligne (`disputes`). `payments_open_stripe_dashboard` (`POST /payments/stripe/dashboard`) accepte un `paymentId` facultatif pour ouvrir le tableau de bord Stripe sur ce paiement.

- **Rembourser un paiement en ligne par un assistant ou l'API**

  Votre assistant (avec `refund_payment`) et vos scripts (avec `POST /payments/{paymentId}/refunds`) peuvent désormais rembourser tout ou partie d'un paiement fait en ligne par votre client, vers la carte qui l'a réglé, par Stripe. Chaque remboursement attend votre accord sur une page Louez, qui montre le montant, la carte créditée, le paiement, ce qui a déjà été remboursé et ce qui reste remboursable, dans la devise du paiement. L'argent sort de votre solde Stripe ; les frais de plateforme sur cette part sont rendus. Aucun message n'est envoyé à votre client.

  Un accord donne un remboursement, jamais deux, même si la demande est renvoyée ou que Stripe tarde à répondre. Si Stripe n'a pas encore répondu, le remboursement apparaît en attente, et `get_refund` (ou `GET /payments/{paymentId}/refunds/{refundId}`) indique comment il s'est terminé ; le lire plus souvent que toutes les 30 secondes renvoie le même état. Stripe peut encore refuser un remboursement après votre accord, par exemple si un litige a été ouvert entre-temps : le remboursement apparaît alors en échec avec la raison, et rien d'autre ne change. Un litige ouvert juste avant que Louez n'envoie le remboursement le fait refuser et laisse votre accord inutilisé ; une fois le litige terminé, redemandez. Les remboursements partiels peuvent se succéder ; un remboursement fait entre-temps met fin à un accord donné avant lui. Dans le tableau de bord, vous remboursez depuis l'historique des paiements de la réservation.

- **Essayer Louez dans une boutique de démo de votre métier**

  Un loueur peut désormais essayer Louez en un clic, sans compte : /demo/ski, /demo/velo et /demo/evenementiel ouvrent une boutique dédiée à ce métier, avec un catalogue, des clients et des réservations fictifs, et une journée déjà commencée. Le visiteur réserve sur la boutique en ligne comme le ferait un client, avec un paiement simulé, puis voit la réservation arriver dans le tableau de bord, fait sortir le matériel et gère la caution. Rien n'est envoyé, débité ni publié depuis une boutique de démo, et elle est supprimée au bout de 24 heures. « Créer ma boutique gratuite » mène à l'inscription.

### 🚀 Améliorations

- **Une étape que votre assistant vous confie garde un seul lien**

  Quand votre assistant IA vous confie une étape que vous seul pouvez faire dans Louez, comme connecter Stripe, ajouter la carte de facturation ou approuver une invitation dans l'équipe, son lien reste désormais le même pendant toute l'étape. Si l'assistant redemande, vous recevez le même lien avec plus de temps pour l'utiliser, et le lien donné plus tôt ouvre la même page. `handoffs_get` (`GET /handoffs/{id}`) renvoie désormais le lien sous `url`, pour que l'assistant puisse vous le redonner, et l'étape en attente de la boîte de réception ouvre directement cette page. Si l'assistant a redemandé pendant que la page était ouverte, votre clic ne fait rien : la page montre la demande telle qu'elle est maintenant et vous la redemande, pour que vous n'approuviez jamais que ce que vous avez lu.

- **Choisir les événements qui arrivent sur votre téléphone**

  Paramètres → Notifications a une colonne Push : activez ou désactivez les notifications push pour chaque événement de réservation et de paiement, pas seulement pour les nouvelles réservations. Les refus, retraits et clôtures, que vous faites vous-même, n'affichent plus d'interrupteur email qui ne pouvait jamais rien envoyer.

- **Confirmer une réservation au-delà de votre stock**

  Accepter une demande ou confirmer un devis que votre stock ne couvre plus n'est plus une impasse. Louez montre les produits qui manquent, avec la taille ou la couleur demandée par chaque ligne, et combien il en reste, et vous pouvez confirmer quand même : la réservation apparaît alors comme sur-réservée dans son historique et dans votre boîte de réception, comme lorsque vous en créez ou modifiez une au-delà de votre stock. Cela fonctionne depuis la liste des réservations, les réservations d'un produit et la page de la réservation, et une demande payée qui a perdu son stock peut désormais être confirmée de cette façon.

  Quand c'est le délai que vous gardez entre deux locations qui bloque des lignes de la réservation, Louez les liste et vous laisse confirmer quand même, avec moins de temps entre ces locations : l'historique l'indique comme une marge de rotation réduite, et la confirmation n'ajoute rien à votre boîte de réception puisque c'est votre choix. Modifier cette réservation ou sa voisine ne la fait plus apparaître dans votre boîte de réception comme sur-réservée, et une réservation que vous créez ou modifiez quand même alors que seul le délai la bloque apparaît aussi en marge de rotation réduite, pas en sur-réservation. Une réservation qui manque des deux côtés vous demande deux fois, une pour le délai et une pour le stock. Une unité affectée à la réservation dont une autre réservation a besoin, et un consommable épuisé, bloquent toujours la confirmation : retirez ou remplacez l'unité, puis confirmez à nouveau.

  Un assistant ou une application connectée à votre boutique peut aussi confirmer au-delà du stock ou du délai. Louez lui donne d'abord un lien pour vous : vous voyez les produits qui manquent sur une page Louez, et la réservation n'est confirmée qu'une fois que vous l'avez approuvée. Votre assistant intégré vous laisse ce choix sur la page de la réservation. Vos clients ne peuvent pas accepter un devis que votre stock ou votre délai ne couvre pas, et un paiement ne confirme pas une telle demande : elle attend que vous la confirmiez vous-même ou que vous libériez le stock.

- **Voir ce que coûte un changement de formule avant de confirmer**

  Quand vous choisissez une autre formule ou une autre période de facturation, la fenêtre montre désormais le montant débité aujourd'hui, ou le jour où la nouvelle formule commence. Un changement plus cher est débité tout de suite et s'applique aussitôt. Un changement moins cher commence à la fin de la période déjà payée, et vous gardez votre formule actuelle jusque-là : la page de la formule montre le changement prévu, et vous pouvez garder votre formule actuelle à la place.

- **Voir votre solde Stripe avant de rembourser un paiement en ligne**

  Quand vous remboursez un paiement en ligne depuis l'historique des paiements d'une réservation, le récapitulatif montre désormais votre solde Stripe disponible dans la devise du paiement. Si le remboursement dépasse ce solde, Louez le dit avant que vous confirmiez : combien Stripe prélèvera sur votre compte bancaire ou, si votre solde est déjà négatif, le solde négatif auquel le remboursement l'amène. Vous cochez alors une case pour confirmer le remboursement du montant affiché, et il passe comme d'habitude. Changer le montant vous redemande de confirmer, et un montant couvert par votre solde ne demande rien. Quand Stripe ne donne pas le solde à temps, la fenêtre fonctionne comme avant. Les comptes Stripe couverts par la plateforme, comme les comptes Express, fonctionnent autrement : voir « Un remboursement au-delà de votre solde Stripe attend votre solde ».

- **Auto-héberger Louez avec toutes les fonctionnalités et sans aucune facturation Louez**

  Facturation désactivée (par défaut), chaque boutique a toutes les fonctionnalités sans limite de formule, et les pages formule, facturation, parrainage et administration de la plateforme, les incitations à changer de formule et au parrainage, les conditions d'utilisation de Louez Cloud et son offre sur la page de connexion disparaissent ; la page de connexion renvoie toujours à la politique de confidentialité. Les paiements en ligne ne demandent plus que `STRIPE_SECRET_KEY` et `STRIPE_CONNECT_WEBHOOK_SECRET`, sans prix de formule, et l'assistant IA du tableau de bord fonctionne pour toutes les boutiques dès qu'une clé de fournisseur IA est définie. Une instance multi-boutique auto-hébergée ne cite plus LumyCloud comme hébergeur dans ses mentions légales ; Louez Cloud définit `LOUEZ_HOSTED_BY=lumycloud`.

- **L'API refuse une requête qui ne dit pas clairement ce qu'elle veut**

  L'API REST répond désormais par une erreur au lieu de deviner, dans trois cas. Un corps de requête envoyé dans un autre format que JSON est refusé avec `415`. Une opération qui ne prend pas de corps, comme la duplication d'un produit, en refuse un. Et quand l'adresse désigne un enregistrement et le corps un autre, la requête est refusée avec `400` et le code `PATH_PARAMETER_CONFLICT` ; répéter le même identifiant dans les deux reste possible. Une requête construite comme le documente la référence de l'API n'est pas concernée.

- **Vous approuvez les paiements, sur-réservations et retraits de membres que votre assistant demande**

  Quand un assistant connecté ou une clé API demande d'enregistrer un paiement ou une restitution de caution, de supprimer un paiement, de retirer un membre, d'annuler une invitation, ou de confirmer une réservation au-delà de votre stock ou de votre délai entre deux locations, rien ne se passe tant que vous ne l'avez pas approuvé. L'assistant vous donne un lien : vous l'ouvrez connecté à Louez, lisez le résumé de l'action fait par Louez, et approuvez ou refusez. Cela vaut même sur une connexion dont les confirmations sont désactivées. Vous n'avez rien à régler ; les actions que vous faites vous-même dans le tableau de bord, ou que vous demandez à l'assistant intégré, fonctionnent comme avant.

  Pour une intégration, le premier appel de ces actions répond désormais `APPROVAL_REQUIRED` (HTTP 412) au lieu de `CONFIRMATION_REQUIRED`, avec un lien pour le titulaire de la clé dans `data.details.approval.url`. Interrogez `GET /handoffs/{id}` (MCP : `handoffs_get`) avec l'identifiant de l'accord, en espaçant les appels d'au moins `pollAfterSeconds`, jusqu'à ce que son statut soit `approved`, `completed`, `failed` ou `expired`. Seul `approved` signifie qu'il faut renvoyer la même requête avec cet identifiant dans `Louez-Confirmation` (MCP : `confirmationToken`). Pour `completed`, ne l'exécutez pas à nouveau ; pour `failed`, lisez `failure` et `decision` ; pour `expired`, demandez un nouvel accord seulement si l'action est toujours souhaitée. Une intégration qui renvoie le jeton de confirmation, comme avant, reçoit de nouveau `APPROVAL_REQUIRED` et ne change rien : elle ne peut pas mener ces actions sans une personne. Un jeton émis pour elles avant cette version ne fonctionne plus. Toutes les autres confirmations sont inchangées. La section « Approvals » de la référence de l'API liste chaque réponse.

  Avant, le premier appel répondait :

  ```json
  {
    "status": 412,
    "data": {
      "code": "CONFIRMATION_REQUIRED",
      "details": { "preview": { "summary": "…" }, "confirmationToken": "…", "expiresAt": "…" }
    }
  }
  ```

  Désormais, il répond :

  ```json
  {
    "status": 412,
    "data": {
      "code": "APPROVAL_REQUIRED",
      "details": {
        "preview": { "summary": "…" },
        "approval": {
          "id": "…",
          "url": "https://…/handoffs/…",
          "status": "pending",
          "expiresAt": "…",
          "pollAfterSeconds": 30,
          "decision": null
        },
        "confirmationToken": "…"
      }
    }
  }
  ```

- **Votre assistant lit ce que vous avez décidé, et pourquoi**

  Quand votre assistant IA demande à inviter quelqu'un dans votre équipe, la page d'accord a désormais un champ où vous pouvez ajouter quelques mots pour l'assistant (500 caractères au plus) avant d'approuver ou de refuser. L'assistant lit votre réponse dans `handoffs_get` (`GET /handoffs/{id}`) sous `decision` : approuvé ou refusé, quand, et vos mots si vous en avez ajouté. Si vous approuvez mais que l'invitation ne peut plus partir, par exemple parce que votre équipe n'a plus de place, l'assistant lit que vous avez approuvé et pourquoi cela n'a pas pu se faire, au lieu d'un refus. Vos mots sont conservés en texte brut.

- **La mention « Propulsé par » de votre boutique nomme votre métier**

  Sur Louez Cloud, la mention « Propulsé par » en bas de votre boutique en ligne dit désormais ce qu'est Louez pour votre type de commerce, dans la langue du visiteur. Un loueur de vélos affiche « Propulsé par Louez, logiciel de location de vélos », et le lien ouvre la page Louez consacrée à la location de vélos. Les loueurs de ski, d'outillage, de sports nautiques et de son et lumière ont la même mention pour leur métier. Louez déduit le métier des produits et catégories de votre catalogue, et seulement quand un métier domine nettement. Les autres boutiques affichent « Propulsé par Louez », qui renvoie à la page d'accueil de Louez. Les instances auto-hébergées gardent leur mention « Propulsé par Louez.io ».

### 🔁 Changements

- **Un remboursement au-delà de votre solde Stripe attend votre solde**

  Si votre compte Stripe est couvert par la plateforme, comme un compte Express, la plateforme ne peut plus avancer un remboursement que votre solde Stripe disponible ne couvre pas. Quand vous remboursez un paiement en ligne pour plus que ce solde, la fenêtre de remboursement indique que votre solde ne le couvre pas et le bouton de remboursement reste grisé. Quand votre solde contient quelque chose, un bouton rembourse ce montant tout de suite à la place : il remplit le montant, et vous le confirmez comme n'importe quel remboursement. Pour rembourser vos nouveaux paiements au-delà de votre solde, passez à votre propre compte Stripe : la fenêtre renvoie à vos paramètres de paiement, où vous pouvez changer sans interrompre vos paiements. Les paiements déjà encaissés restent sur votre compte actuel, et leurs remboursements sortent toujours de son solde. Quand d'autres boutiques que vous ne gérez pas partagent ce compte Stripe, la fenêtre n'affiche pas son solde, et un remboursement qu'il ne couvre pas est toujours refusé. Les remboursements en cours d'envoi comptent dans votre solde jusqu'à ce que Stripe les effectue : deux remboursements envoyés au même moment, même sur deux réservations, ne peuvent pas le dépasser à eux deux. Quand Stripe ne donne pas votre solde, la fenêtre vous demande de réessayer dans un instant, et rien n'est remboursé.

  Les comptes Stripe que vous gérez vous-même, comme les comptes Standard, ne sont pas concernés : Louez vous prévient toujours et vous demande de confirmer, et Stripe prélève votre compte bancaire.

  Pour une intégration ou un agent, `refund_payment` (`POST /payments/{paymentId}/refunds`) refuse un tel remboursement avec `REFUND_EXCEEDS_AVAILABLE_BALANCE`, dont les `details` donnent le solde disponible, le montant demandé et la devise, avant qu'aucun accord ne soit demandé ou utilisé, et répond `REFUND_BALANCE_UNAVAILABLE`, que vous pouvez réessayer, quand Stripe ne donne pas le solde ou le compte. Un accord déjà donné reste valable pendant son heure : rien n'a été remboursé, et vous pouvez l'exécuter une fois votre solde suffisant, ou demander un montant plus petit.

- **Les boutiques existantes gardent leur tarif à l'usage quand l'offre des nouvelles boutiques change**

  Jusqu'ici, une boutique sans tarif enregistré sur son abonnement payait ce que disait `PAYG_DEFAULT_PRICING` au moment donné, et une boutique sans ligne d'abonnement recevait aussi la valeur actuelle de `PAYG_FREE_RESERVATIONS`. Changer l'une de ces variables modifiait le prix de ces boutiques sans prévenir. Chaque boutique paie désormais le tarif inscrit sur sa propre ligne d'abonnement. `PAYG_DEFAULT_PRICING` disparaît : une nouvelle boutique reçoit la grille intégrée, et `PAYG_FREE_RESERVATIONS` ne s'applique plus qu'aux boutiques créées ensuite. Passer d'une formule au paiement à l'usage et inversement, un abonnement qui prend fin, une récompense de parrainage ou un enregistrement par un administrateur ne changent plus ce que paie une boutique.

  Auto-hébergement : la facturation est désactivée sauf avec `LOUEZ_BILLING=cloud`. Rien n'est écrit pour les boutiques auto-hébergées, mono ou multi-boutique : aucune nouvelle ligne d'abonnement ou de frais, aucune facture de fin de mois, aucune récompense de parrainage, et aucun frais Stripe Connect sur les paiements des réservations, les paiements des clients arrivent donc en entier à la boutique. Louez ne fixe aucun quota de SMS ou de crédits IA, puisque vous payez vos propres fournisseurs, et refuse les achats de la plateforme (abonnement, recharges SMS et IA). Les lignes écrites par une version précédente sont conservées mais ne servent plus : les frais enregistrés avant la mise à jour ne sont jamais facturés, et un abonnement déjà en cours sur votre compte Stripe continue de se renouveler jusqu'à son annulation. La migration `0081_pricing_version` ajoute `subscriptions.pricing_version` et le renseigne sur les lignes d'abonnement existantes où il est vide et où `pay_as_you_go_config` est défini ; elle ne lit ni `LOUEZ_BILLING` ni aucune autre variable, et ne change aucun prix.

  Louez Cloud : définissez `LOUEZ_BILLING=cloud` dans l'environnement avant de déployer. La migration `0081_pricing_version` ne renseigne `pricing_version` que sur les lignes qui ont déjà un `pay_as_you_go_config`, quelle que soit la valeur de `LOUEZ_BILLING` : les autres restent sans version. Vérifiez avec l'audit en lecture seule (`pnpm payg:audit-pricing`) qu'aucune ligne n'a de configuration vide et qu'aucune boutique n'en manque. Au démarrage, l'application journalise une erreur quand `LOUEZ_BILLING` vaut autre chose que `off` ou `cloud`, ou quand `LOUEZ_MODE=platform` et `STRIPE_PRICE_PRO_MONTHLY` sont définies sans `LOUEZ_BILLING`.

### 🩹 Corrections

- **Une carte refusée peut être réessayée sur une réservation de la place de marché**

  Quand la carte d'un client est refusée pendant le paiement d'une réservation de la place de marché, la réservation reste désormais en attente pendant qu'il réessaie avec une autre carte. Elle est confirmée une fois payée. Si la page de paiement expire sans paiement, la réservation est annulée. Vous recevez toujours un message pour chaque tentative refusée, et elle apparaît dans l'historique de la réservation.

- **Une empreinte de caution n'est posée qu'une fois sur la carte du client**

  Demander une empreinte de caution deux fois au même moment, par un second clic, depuis deux onglets ou par un assistant, ne pose plus qu'une seule empreinte sur la carte du client. Quand Stripe tarde à répondre ou échoue, Louez s'enquiert de la même empreinte au lieu d'en poser une autre : tant que Stripe ne l'a pas confirmée ou refusée, la réservation indique que l'empreinte n'est pas confirmée, votre boîte de réception le montre, et aucune seconde empreinte n'est posée. Libérer ou capturer une empreinte ne touche jamais qu'elle : celle que votre client a autorisée entre-temps reste sur sa carte et sur la réservation. Une seconde autorisation pour une caution déjà détenue est libérée, et Louez relance Stripe jusqu'à ce qu'elle le soit ; l'historique des paiements la montre en cours de libération, jamais comme une empreinte, et votre boîte de réception vous prévient quand Stripe n'a pas confirmé la libération au bout d'une demi-heure. Quand Stripe ne confirme jamais une empreinte demandée, la section caution de la réservation vous permet de clore la demande, après avoir vérifié les Paiements du tableau de bord Stripe du compte sur lequel elle a été demandée. Louez cherche d'abord cette empreinte lui-même et l'enregistre s'il la trouve et qu'elle correspond à votre demande ; sinon, la demande est close et vous pouvez demander une nouvelle empreinte. Si Louez trouve pour votre demande une empreinte qui ne correspond plus (son montant, sa carte ou sa référence ont été modifiés dans Stripe), la demande reste ouverte et Louez vous le signale : annulez cette empreinte dans Stripe, puis clôturez à nouveau la demande ; tant que Stripe ne la montre pas annulée, Louez ne clôt pas la demande, même si une recherche ultérieure ne trouve plus cette empreinte. Si vous la capturez dans Stripe à la place, Louez n'enregistre pas ce montant et la demande reste ouverte : contactez le support Louez. Clore n'annule rien chez Stripe : si cette empreinte apparaît plus tard et correspond à votre demande, Louez l'enregistre quand Stripe la signale, comme caution de la réservation si elle n'en a pas, et la libère si une autre empreinte la garantit déjà ; clore alors qu'une empreinte existe peut donc laisser un temps une empreinte en trop sur la carte de votre client. Une autorisation visible dans Stripe que Louez n'a pas enregistrée se traite depuis Stripe : annulez-la là-bas. Une tentative échouée ne vous alerte plus une fois qu'une autre empreinte a réussi, et l'historique des paiements ne garde que la dernière tentative échouée.

  Ce qui n'est pas encore couvert : une empreinte que votre client donne sur sa propre page alors qu'une empreinte que vous avez demandée n'est pas encore confirmée peut en poser deux ; la seconde est libérée. La date d'expiration affichée pour une empreinte est celle à laquelle la banque la libère, et une empreinte posée avant un changement de compte Stripe peut encore être capturée ou libérée. Supprimer votre compte abandonne aussi toute libération que Louez devait encore faire : une telle empreinte en trop reste alors sur la carte de votre client jusqu'à son expiration.

- **Une empreinte de caution reste sur la réservation une fois la location payée**

  Quand votre client autorise la caution avant de payer une demande, la réservation payée garde désormais cette empreinte : elle montre la caution comme détenue, sur la carte qui la porte, et ne propose plus d'en poser une seconde. Une caution capturée reste capturée. Une caution libérée ou échouée prend toujours la carte avec laquelle votre client paie, pour que vous puissiez y poser une nouvelle empreinte.

- **Un produit dupliqué garde ses photos**

  Un produit dupliqué partage ses photos avec l'original. Retirer ou remplacer une photo sur l'un d'eux, ou supprimer l'une de ses versions après une amélioration par IA ou un détourage, ne supprime plus la photo que l'autre affiche encore : une photo ne quitte votre stockage qu'une fois que plus rien dans votre boutique ne l'utilise, qu'il s'agisse d'un produit, d'une unité, d'une réservation passée, d'une catégorie, des logos et photos de bandeau de votre boutique en ligne ou d'une inspection. Une réservation continue d'afficher la photo du produit réservé, même quand le produit ne l'utilise plus.

  Dans le formulaire produit, retirer une photo d'une nouvelle unité ne la supprime que si elle a été envoyée dans ce formulaire, jamais une photo déjà enregistrée sur l'unité d'un autre produit.

- **Un remboursement apparaît comme un remboursement, dit effectué seulement une fois confirmé par Stripe**

  Sur la page d'une réservation, le remboursement d'un paiement en ligne n'apparaît plus comme de l'argent reçu. La tuile du paiement en ligne, dans la carte Paiements, indique le dernier mouvement d'argent en ligne de la location : le paiement reçu, ou son remboursement, précédé d'un signe moins, comme l'historique des paiements montre un remboursement enregistré à la main. Louez compte un remboursement dès que Stripe l'effectue, mais ne le dit effectué qu'une fois qu'il sait que Stripe l'a réglé :

  - Un remboursement demandé par votre assistant affiche « Remboursement en cours » jusqu'à la confirmation de Stripe, puis « Remboursement effectué ».
  - Un remboursement fait dans le tableau de bord de Stripe, ou par Louez avant que les remboursements soient suivis jusqu'au bout, affiche « Remboursement émis sur Stripe » : Stripe l'a effectué, et Louez ne sait pas s'il a été réglé.
  - Un remboursement que Stripe n'a pas pu faire apparaît en échec et barré, jamais comme de l'argent rendu.
  - Un paiement remboursé en totalité n'est marqué remboursé que lorsque chacun de ses remboursements est connu comme effectué. Sinon, par exemple pendant que l'un d'eux est en cours, ou quand l'un d'eux n'a peut-être pas sa propre ligne comme certains remboursements anciens, le paiement affiche « Remboursement émis sur Stripe ».

  L'historique de la réservation n'appelle plus un remboursement « Paiement modifié » avec un signe plus. Il nomme le remboursement et son état comme ci-dessus, avec le montant rendu et, pour un remboursement demandé par votre assistant, la personne qui l'a approuvé. Cela vaut aussi pour les lignes écrites plus tôt par les remboursements en ligne du tableau de bord et par les remboursements enregistrés à la main. Rien n'y est réécrit. La ligne que Stripe ajoute quand un paiement est remboursé dit désormais ce que Stripe comptait sur le paiement à ce moment, par exemple « Stripe compte 30,00 € de remboursements sur ce paiement », à titre d'information : ce total inclut les remboursements encore en cours.

  Sur la page de compte de votre client, un remboursement listé parmi les paiements apparaît remboursé, émis ou en cours, jamais « payé », et un remboursement échoué n'est pas listé. Un paiement remboursé en totalité n'apparaît remboursé que dans les conditions ci-dessus. L'historique de la page ne montre le total des remboursements compté par Stripe que lorsqu'aucun remboursement de ce paiement n'a sa propre ligne parmi les paiements, comme pour les remboursements les plus anciens, et le présente comme un montant compté par Stripe, non comme de l'argent reçu.

  Quand vous modifiez le total d'une réservation, l'indication sous la différence tient désormais compte de ce que le client a réellement payé. S'il a payé plus que le nouveau total, elle donne le montant à rembourser. S'il doit encore de l'argent, elle indique ce qui reste à payer et ne promet aucun remboursement. Par exemple, une réservation de 100,00 avec 60,00 payés, ramenée à 80,00, affiche désormais « Reste à payer : 20,00 » au lieu de proposer un remboursement de 20,00.

  Pour une intégration, `GET /reservations/{id}` (MCP : `reservations_get`) liste désormais `refunds` : chaque remboursement demandé avec `refund_payment`, son statut tel que le donne `get_refund`, sa ligne de paiement une fois effectué par Stripe, et qui l'a approuvé.

- **Une réservation garde sa devise quand celle de votre boutique change**

  Après un changement de devise de votre boutique, les réservations faites avant gardent la leur. Les empreintes de caution, les demandes de paiement, le paiement en ligne d'une réservation, les prolongations, le contrat, et les emails et SMS qui indiquent un montant utilisent désormais la devise dans laquelle la réservation a été faite, et non la devise actuelle de votre boutique. La page de la réservation dans votre tableau de bord et son formulaire de modification l'affichent aussi. Une capture de caution ou un remboursement par carte est compté dans la devise de l'empreinte ou du paiement dont il provient ; une empreinte posée dans l'ancienne devise de votre boutique se capture depuis votre tableau de bord Stripe. Un paiement par carte encaissé dans une autre devise ne compte plus dans ce que réclame encore une demande de paiement, un paiement en ligne ou une prolongation.

- **Une réservation créée à la main bénéficie de la promotion du produit**

  Une réservation créée depuis le tableau de bord bénéficie désormais de la promotion d'un produit, comme une réservation sur votre boutique en ligne : le même produit, aux mêmes dates et en même quantité, coûte le même prix des deux côtés. Une promotion compte si elle est en cours le jour où vous créez la réservation. Le formulaire de nouvelle réservation affiche le prix avant promotion barré, à côté du prix payé par votre client. Un prix saisi à la main n'est jamais remisé. La réservation garde sa promotion quand vous changez ses dates ou ses quantités plus tard, même après la fin de la promotion. Un produit ajouté à une réservation existante reçoit la promotion en cours le jour de l'ajout, et les lignes déjà réservées gardent leur prix.

- **Une taille promise à une réservation n'est plus proposée à une autre**

  Quand une réservation demande une taille sans choisir sa couleur, ou laisse un autre choix ouvert, Louez lui garde désormais des unités de cette taille : une réservation ultérieure qui en a besoin est refusée en ligne, et vous demande de confirmer une sur-réservation dans le tableau de bord, au lieu de promettre plus d'unités que vous n'en avez. Confirmer un devis ou une demande dont l'unité affectée est partie depuis vers une autre réservation est aussi refusé, en vous indiquant quelle unité remplacer. Affecter une unité dont une telle réservation a besoin vous signale que votre stock est insuffisant.

- **Une taille laissée ouverte par votre client reste à votre choix**

  Quand un client réserve sans choisir de taille ni de couleur, sur la page produit, dans l'ajout rapide ou depuis les accessoires suggérés, la réservation n'affiche plus une taille qu'il n'a jamais choisie. Elle indique que la taille est à définir, et vous affectez n'importe quelle unité qui convient.

- **Une écriture qui a peut-être abouti n'est jamais exécutée deux fois**

  Une nouvelle tentative avec la même clé d'idempotence ne rejoue plus une écriture quand Louez ne sait pas comment s'est terminé le premier appel. Avant, une écriture qui répondait `500` était rejouée par sa nouvelle tentative, même si le premier appel l'avait déjà enregistrée, et un paiement pouvait ainsi être enregistré deux fois. Désormais, une nouvelle tentative avec la même clé répond selon la façon dont le premier appel s'est terminé : un appel réussi renvoie son résultat enregistré ; un appel que Louez a refusé avant de l'exécuter (comme `CONFIRMATION_REQUIRED`, `PERMISSION_DENIED` ou `RESERVATION_BUSY`) est rejoué ; un appel dont Louez ignore l'issue (terminé sur une erreur inattendue, ou dont l'issue n'a pas été enregistrée) répond `OPERATION_OUTCOME_UNKNOWN` avec `details.operationId` et n'est jamais rejoué. Vérifiez alors l'état actuel, et utilisez une nouvelle clé si l'écriture est toujours nécessaire ; une écriture qui demande une confirmation a besoin d'un nouvel aperçu, l'ancien jeton étant consommé si l'écriture a abouti. Si vous ne savez pas comment un appel s'est terminé, réessayez-le avec la même clé : la réponse vous dira lequel des cas s'applique.

- **Les assistants IA lisent les mêmes chiffres que votre tableau de bord**

  Quand vous interrogez ChatGPT, Claude ou l'assistant du tableau de bord sur votre chiffre d'affaires, vos réservations ou vos meilleurs produits, ils obtiennent désormais les chiffres de votre tableau de bord, à la minute près. Jusqu'ici, ils lisaient un résumé construit pendant la nuit, avec un jour de retard et seulement pour les boutiques déjà en ligne : ils pouvaient répondre 0 € alors que votre tableau de bord montrait des paiements encaissés le jour même. Le chiffre d'affaires correspond aux paiements de location reçus, par carte comme en espèces, le jour de leur encaissement, sans les cautions ni les remboursements. Aujourd'hui et le mois en cours suivent le fuseau horaire de votre boutique, sur l'accueil du tableau de bord aussi. Les ventes s'affichent dans la devise de votre boutique : si vous avez changé de devise, les paiements encaissés dans l'ancienne sont exclus des totaux, et les assistants vous disent combien ils représentaient.

- **Une clé API peut désormais accéder à votre équipe, votre abonnement et votre boutique en ligne**

  Quand vous créez une clé API dans Paramètres > Intégrations > MCP, vous pouvez désormais lui donner des droits sur votre boutique en ligne, votre équipe, votre abonnement et vos intégrations, en lecture seule ou en lecture et écriture, comme pour les autres domaines. « Accès complet » les inclut désormais pour les clés que vous créez à partir de maintenant, et « Lecture seule » permet de les lire. Avant, une clé créée dans le tableau de bord ne pouvait pas accéder à ces domaines, même en accès complet, et ses appels y étaient refusés avec `PERMISSION_DENIED`.

  Vos clés existantes gardent leurs droits : créez une nouvelle clé pour donner ces domaines à une intégration. Retirer un membre, annuler une invitation et ajouter la carte sur laquelle Louez vous facture demandent toujours votre accord ou vous renvoient vers une page, quels que soient les droits de la clé.

- **Disponibilités justes sur un serveur qui n'est pas en UTC**

  Sur une instance auto-hébergée dont le serveur tournait dans un autre fuseau horaire qu'UTC, la vérification du stock comparait la fin d'une réservation avec la mauvaise heure : une réservation qui se terminait une ou deux heures après le début d'une autre pouvait passer inaperçue, ou une réservation terminée pouvait encore bloquer. L'application envoie désormais ses dates à la base de données en UTC, quel que soit le fuseau du serveur. Un serveur en UTC, ce qui est le cas par défaut de l'image Docker, n'était pas concerné.

- **Les réservations annulées sur la place de marché rendent leurs consommables à votre stock**

  Quand une réservation confirmée ou en cours de la place de marché est annulée sur la place de marché, ses consommables reviennent désormais dans votre stock, comme lorsque vous annulez depuis le tableau de bord. Si vous terminez ou annulez une réservation au moment même où la place de marché l'annule, votre changement est conservé. Une réservation de la place de marché qui expire avant le paiement montre désormais son annulation dans son historique.

- **La commande garde l'adresse saisie par votre client**

  Au moment de commander, l'adresse, le code postal et la ville que votre client saisit pour lui-même restent tels qu'il les a tapés. Quitter le champ ou appuyer sur Entrée ne les remplace plus par une autre adresse, pas plus qu'une recherche qui répond en retard ou échoue. Une suggestion ne les remplit que si le client la choisit dans la liste, et un choix encore en cours de chargement ne remplit rien si l'un des trois champs change entre-temps. Après un choix, un code postal ou une ville corrigés par le client restent quand il modifie la rue, et l'emplacement choisi est abandonné dès que l'adresse en diffère.

  Dans tous les champs d'adresse, une réponse qui arrive après que la personne a tapé autre chose, ou a quitté l'étape, est désormais ignorée, et une ancienne liste de suggestions ne remplace plus une liste plus récente.

- **Connecter Stripe même quand la description de votre boutique est mise en forme**

  Connecter ou reconnecter Stripe depuis Paramètres > Paiements échouait avec « Erreur lors de la configuration Stripe » quand la description de votre boutique contenait du gras ou plusieurs paragraphes. Votre description est désormais transmise à Stripe en texte brut, et la connexion aboutit.

- **Les clients peuvent régler le solde restant après un acompte**

  Quand une boutique ne fait payer en ligne qu'une partie de la location, le compte du client affiche désormais la réservation comme confirmée avec le solde restant dû et son montant. Un bouton « Régler le solde » ouvre un paiement d'exactement ce qui reste, jusqu'à ce que plus rien ne soit dû ; la réservation indique alors « Tout est en ordre ». Le solde s'affiche dans la devise de la réservation, et une location terminée peut toujours régler ce qu'elle doit.

  Un client qui revient sur une commande interrompue après la confirmation de sa réservation voit désormais ce qui reste à payer, avec un lien vers sa réservation, au lieu d'apprendre qu'aucun paiement supplémentaire n'est nécessaire.

  Aucun débit n'est arrondi au-dessus de ce qui est dû. Dans les devises sans décimales, comme le yen, chaque débit de location, le solde affiché au client et le montant restant sur la réservation sont arrondis à l'unité inférieure de la devise : 100,60 ¥ dus sont débités 100 ¥, et un reste inférieur à un yen compte comme payé.

  Quand ce que doit un client diminue, les pages de paiement qu'il a ouvertes se ferment, pour qu'il ne puisse pas payer l'ancien montant : après l'enregistrement d'un paiement à la main, une baisse du total, l'annulation ou le refus de la réservation, ou la suppression d'un remboursement enregistré, et quand un remboursement échoue chez Stripe. Un paiement que le client a terminé à ce moment précis est conservé : il apparaît sur la réservation comme payé au-delà de son total, et vous remboursez la différence.

  Pour les intégrateurs : chaque réservation de la liste des réservations de l'API inclut désormais sa `currency`.

- **Les clients qui paient à la commande voient que leur paiement est bien reçu**

  Quand un client paie une réservation sur votre boutique en ligne sans être connecté comme client de cette réservation, il revient de la page de paiement sur une page qui indique que son paiement a été reçu, avec le numéro de la réservation et le nom de votre boutique. Avant, il arrivait sur une page de connexion qui ne disait rien du paiement. Quand Louez a enregistré l'envoi de l'email de confirmation, la page le précise. Elle ne montre rien d'autre sur le client ou la réservation, et son adresse ne contient rien qui permettrait de la rouvrir ailleurs. Son unique bouton ouvre la réservation après connexion du client avec un code envoyé à l'adresse email de la réservation, même si quelqu'un d'autre est connecté sur cet ordinateur.

  Un client connecté comme client de la réservation revient toujours sur la réservation elle-même. Si Louez n'a pas encore enregistré le paiement au retour du client, la page indique que le paiement n'a pas encore pu être vérifié, jamais qu'il a été reçu.

  Une fois le paiement enregistré, le panier du navigateur qui a fait la réservation est vidé, une seule fois, pour que les articles qui viennent d'être payés n'y apparaissent plus. Ouvrir le lien de quelqu'un d'autre, ou rouvrir une ancienne confirmation, laisse un panier tel qu'il est. Si le client quitte la page de paiement sans payer, le panier reste tel qu'il était et il peut reprendre le paiement.

- **Les adresses de livraison sont celles que vous ou votre client choisissez**

  Les champs d'adresse qui demandent un emplacement précis (l'adresse de livraison et de récupération à la commande et sur une réservation que vous créez ou modifiez, vos points de retrait et le simulateur de livraison, l'adresse de votre boutique pendant la prise en main et sur la page de contact de votre boutique en ligne) ne remplacent plus le texte saisi par la première adresse trouvée par la recherche. Avant, quitter un tel champ pouvait remplacer discrètement le texte par une autre adresse, et les frais de livraison étaient alors calculés depuis un lieu que personne n'avait choisi.

  Désormais, le texte saisi reste, et le champ indique en dessous de choisir l'adresse dans la liste, ou de la placer sur la carte quand le champ le propose. Revenir dans le champ, ou appuyer sur Entrée, réaffiche les suggestions pour ce texte ; les flèches et Entrée en choisissent une. Tant qu'aucune adresse n'est choisie, aucun frais de livraison n'est calculé : l'étape de livraison de la commande ne peut pas continuer et une réservation que vous créez ne peut pas être enregistrée, comme avant quand l'adresse manquait. Quand vous modifiez une réservation, chaque adresse de livraison ou de récupération doit être choisie dans la liste ou placée sur la carte avant que la réservation puisse être enregistrée, sinon ce trajet repasse en retrait en boutique.

  À la commande, choisir la livraison part désormais de l'adresse donnée par votre client, même s'il l'a tapée sans la choisir : un appui sur le champ affiche les suggestions correspondantes pour la confirmer. Une recherche d'adresse qui ne répond pas en 10 secondes est abandonnée, pour que le champ ne reste jamais bloqué sur son indicateur de chargement, et appuyer sur Entrée ou revenir dans le champ relance la recherche. Les adresses déjà enregistrées avec leur emplacement restent telles quelles.

- **Modifier une réservation vérifie votre stock**

  Quand vous ajoutez un produit à une réservation, augmentez une quantité ou déplacez ses dates, Louez vérifie désormais que le stock est libre, comme à la création d'une réservation. S'il manque quelque chose, vous voyez quels produits et combien il en reste, et vous pouvez enregistrer quand même : la réservation apparaît alors comme sur-réservée dans son historique et dans votre boîte de réception, jusqu'à ce qu'une modification ultérieure la ramène dans les limites de votre stock. Déplacer les dates d'une réservation sur une période chargée n'est plus refusé d'office.

  Si quelqu'un d'autre a modifié la réservation pendant que vous la modifiiez, votre modification n'est pas enregistrée et Louez vous demande de recharger la page, pour qu'un total ne puisse plus se retrouver décalé par rapport à ses lignes.

- **Recevoir un email quand un client paie ou qu'un paiement échoue**

  Quand un client paie une réservation en ligne, ou qu'un paiement n'aboutit pas, vous recevez désormais un email avec le client, les dates et le montant. Ces emails suivent vos réglages de notification, comme le fait désormais le nouvel email de demande : désactivez l'email d'un événement et il cesse.

- **Les rapports d'inspection montrent leurs photos**

  Le PDF d'un rapport d'inspection montre désormais les photos prises pendant l'inspection, ainsi que votre logo, quel que soit leur format d'enregistrement. Avant, les photos prises dans le tableau de bord et les logos enregistrés en WebP étaient absents du rapport. Cela vaut aussi pour les rapports des inspections déjà enregistrées : chaque rapport est construit à son ouverture, il montre donc aussi leurs photos. Une photo qui ne peut plus être lue garde sa place dans le rapport, marquée comme indisponible, pour que le rapport ne cache jamais qu'elle a existé. Le PDF du contrat de location affiche aussi un logo WebP.

  Sur une installation auto-hébergée qui sert elle-même ses fichiers (`S3_PUBLIC_URL=/files`), enregistrer une inspection avec photos et changer votre photo de profil n'échouent plus.

  L'historique de la réservation nomme les étapes de l'inspection (commencée, terminée, dommage constaté, signée) au lieu d'afficher leurs noms techniques.

- **Les paiements en ligne fonctionnent avec la stack Compose fournie**

  Sur une installation auto-hébergée démarrée avec le `docker-compose.yml` fourni, les paiements en ligne restaient désactivés même avec Stripe configuré : le secret du webhook Stripe Connect défini dans `.env` n'atteignait jamais l'application. Le fichier Compose transmet désormais `STRIPE_CONNECT_WEBHOOK_SECRET` : le définir avec `STRIPE_SECRET_KEY` active les paiements après `docker compose up -d`.

- **La performance des produits montre le chiffre d'affaires et les réservations de chaque produit**

  Demander à votre assistant vos produits les plus performants donne désormais le chiffre d'affaires de chaque produit, c'est-à-dire les paiements reçus pour lui hors remboursements, et son nombre de réservations payées, comme sur la page produit. Les deux affichaient zéro.

- **Les devis fonctionnent sur les nouvelles installations auto-hébergées**

  Sur une installation auto-hébergée créée de zéro, envoyer ou refuser un devis échouait, car la base de données ne connaissait pas ces deux statuts de réservation. Une mise à jour les ajoute. Les installations existantes qui acceptent déjà les devis ne sont pas concernées.

- **Les remboursements faits dans Stripe apparaissent sur la réservation**

  Un remboursement fait depuis votre tableau de bord Stripe, ou le remboursement d'une caution retenue, apparaît désormais dans les paiements de la réservation, avec son avoir quand la facturation est activée. Les frais Louez prélevés sur un paiement sont rendus en proportion de l'argent que vous ne gardez plus, après chaque remboursement et tant qu'une rétrofacturation bloque les fonds.

- **Refuser une demande payée rend sa réservation gratuite**

  Quand un client a payé en ligne mais que la réservation est restée en attente, par exemple parce qu'un article n'était plus disponible, la refuser depuis le tableau de bord rend désormais la réservation gratuite qu'elle avait consommée, et abandonne les frais pas encore facturés pour elle, comme le faisait déjà l'annulation.

- **Les réservations que vous créez comptent votre stock comme les réservations en ligne**

  Quand vous créez une réservation dans le tableau de bord, Louez compte désormais votre stock exactement comme pour une réservation en ligne. Une réservation de la place de marché dont le blocage a expiré ne bloque plus vos dates ni les consommables qu'elle avait mis de côté, et une ligne sans taille choisie est acceptée dès que les unités restantes la couvrent, quelles que soient leurs tailles, au lieu de vous demander de confirmer une sur-réservation ; un devis créé ainsi peut aussi être confirmé. Quand un consommable manque par rapport à ce que vous avez en stock, Louez vous le signale.

- **Les changements de statut par l'assistant ou MCP fonctionnent comme dans le tableau de bord**

  Quand vous confirmez, refusez, annulez, marquez retirée ou rendue une réservation par l'assistant du tableau de bord ou un client MCP, Louez fait désormais ce que fait le tableau de bord : il refuse une confirmation quand un article est déjà réservé à ces dates, envoie à votre client les mêmes emails, vous envoie les mêmes notifications, et crée ou annule le contrat d'assurance Tulip. Il enregistre ou retire aussi les frais comme le tableau de bord ; jusqu'ici ces changements n'étaient pas facturés. Au paiement à l'usage, une confirmation ajoute les frais de réservation, ou utilise l'une de vos réservations gratuites tant qu'il vous en reste, et une réservation de la place de marché ajoute aussi les frais de place de marché, quelle que soit votre formule. Chaque changement apparaît dans l'historique de la réservation sous votre nom, avec le motif de refus donné par MCP, que votre client reçoit aussi dans l'email de refus comme depuis le tableau de bord, et la place de marché prend désormais en compte les changements de statut faits ainsi sur ses réservations.

- **Les boutons d'une étape que votre assistant vous confie fonctionnent à nouveau**

  Quand votre assistant IA vous confie une étape que vous seul pouvez faire dans Louez, comme connecter Stripe, ajouter la carte de facturation ou approuver une invitation dans l'équipe, sa page a un bouton pour continuer ou répondre. Dans les navigateurs récents, ce bouton menait à une page d'erreur et rien ne se passait. Il fonctionne désormais : vous continuez, approuvez ou refusez comme la page l'indique.

- **Cocher une case à la commande ne fait plus remonter la page en haut**

- **Les variantes se gèrent par produit, avec un retrait en un clic**

  Désactiver une variante comme Taille la masquait dans le tableau de bord, alors que la boutique en ligne continuait de répartir le stock selon elle et de la demander sur la page d'accueil. Désactiver une variante ne fait plus que cesser de la proposer pour les nouveaux produits : les produits qui l'utilisent la gardent partout. Pour retirer une variante de vos produits, supprimez-la dans chaque formulaire produit, ou utilisez la nouvelle action de retrait des produits dans le gestionnaire de variantes, qui liste les produits concernés et explique ce qui change avant que vous confirmiez. Le stock est de nouveau compté comme un seul ensemble et les réservations à venir peuvent être servies par n'importe quelle unité. Une variante encore utilisée par des produits ne peut plus être supprimée par erreur. Un produit dont les unités portent une taille ou une couleur qu'il n'a jamais déclarée affiche désormais cette variante dans son formulaire, comme le faisait déjà la boutique en ligne, et l'enregistrement n'efface plus les valeurs. Ajouter une variante à un produit qui a déjà des réservations prises sans elle fonctionne désormais : ces réservations peuvent être servies par n'importe quelle unité, et la boutique en ligne les compte sur l'ensemble du produit pour qu'aucune unité ne soit proposée deux fois.

- **Rédiger le slogan de votre boutique avec des consignes plus claires**

  Un champ de slogan vide vous invite désormais à décrire votre activité en une phrase. Il n'affiche plus une entreprise de location fictive qu'on pouvait confondre avec votre propre slogan enregistré.

---

## [2.3.1] - 14 octobre 2026

### 🐳 Auto-hébergement

- 🩹 **Les variables optionnelles vides ne cassent plus la stack Compose fournie** — `docker-compose.yml` transmet les intégrations non renseignées comme des chaînes vides (`${VAR:-}`). La configuration publique les traite désormais comme absentes au lieu de les rejeter, ce qui renvoyait une erreur 500 sur chaque page d'un `docker compose up -d` neuf en 2.3.0. Signalé dans #65.
- 🧪 **CI** — Le smoke test de l'image démarre avec les mêmes valeurs vides, et le test Compose charge désormais une page et non plus seulement le point de santé.

---

## [2.3.0] - 14 octobre 2026

### 🏪 Boutique en ligne & commande

- 🛒 **Boutique de location repensée** — Les clients choisissent leurs dates, parcourent le catalogue et ajoutent matériel, variantes et accessoires directement depuis la liste, puis vérifient leur panier avant de réserver. Navigation et filtres sont conservés d'une page à l'autre, le stock indisponible est filtré.
- 🖼️ **Éditeur d'apparence plein écran** — Aperçu en direct, texte du bandeau placé librement sur la photo, mise en page du bandeau choisie par la boutique, favicon et slogan.
- 📅 **Disponibilités plus fiables** — Le calendrier précharge et valide les disponibilités, les tarifs saisonniers s'affichent dans les calendriers et les détails de prix, le retour est un choix unique.
- 💳 **Paiements plus sûrs** — Reprise des paiements en attente sans doublon, fausses confirmations évitées, minimums Stripe respectés et commandes échouées annulées.
- 🧾 **Commande affinée** — Autocomplétion d'adresse, étapes et couverture d'assurance plus claires, caution exclue du total produit, remises masquées au-delà du plafond d'affichage de la boutique.
- 🧩 **Widget intégrable** — Reconstruit autour de champs date et heure séparés, redimensionnement fiable et aperçu côté site hôte.
- 🔍 **SEO** — Slugs produits et catégories lisibles, langue de repli, réglage de vérification Search Console ; OpenFreeMap remplace CARTO pour les cartes.

### 📦 Produits & tarification

- 💶 **Prix fixe et stock consommable** — Articles au forfait indépendants de la durée, consommables vendus plutôt que restitués, accessoires obligatoires et stock non suivi.
- 📈 **Éditeur de tarifs** — Paliers de tarifs avec simulation, tarifs saisonniers répartis sur toute la durée de location, promotions dans les formulaires et les listes.
- 🏷️ **Variantes par produit** — Les variantes sont gérées par produit ; les réservations sans variante choisie restent flottantes jusqu'à l'affectation, et les variantes et valeurs existantes sont préservées.

### 📅 Réservations, tableau de bord & compte client

- 🧾 **Identité de facturation par réservation** — Chaque réservation conserve son propre instantané de facturation.
- 🔙 **Navigation retour** — Calendrier et planning retrouvent la date consultée, l'en-tête de réservation utilise l'historique natif.
- 🗓️ **Calendrier** — Icônes distinctes pour livraison et retour ; les données de timeline passent par des procédures oRPC limitées à la boutique.
- 🔐 **Permissions** — Les droits de gestion de boutique sont appliqués sur les opérations sensibles et reflétés dans toute l'interface.
- 👤 **Compte client** — Les clients voient cautions, mises à jour, rapports d'inspection et détails de livraison, peuvent demander une annulation et supprimer leur compte.
- 🛍️ **Canaux de vente** — Réglages simplifiés et intégration de la place de marché Reeent : canal catalogue, API de réservation et boutique sans habillage.

### 🌍 Langues, documents & marque

- 🌐 **Treize langues** — L'application, les documents et les démos sont alignés sur les treize langues du site ; dates et nombres suivent la langue active ; la langue de commande est conservée dans les emails et contrats clients.
- 📄 **Documents** — Mises en page PDF rafraîchies avec les articles assurés signalés, réservations boutique imprimées comme signées à la commande, police Inter embarquée pour que chaque langue imprime ses caractères, numéros de page qui ne cassent plus les longs documents.
- ✉️ **Emails** — Modèles transactionnels unifiés sur des jetons de design partagés ; les notes client apparaissent dans l'email de demande au loueur.
- 🔑 **Mot de passe optionnel** — Les commerçants peuvent ajouter un mot de passe à côté de la connexion par lien magique, avec limitation du nombre de tentatives.
- ✨ **Nouveau symbole de marque** — Adopté sur toutes les icônes, avec des icônes PWA versionnées pour que les applications installées le récupèrent.

### 🐳 Auto-hébergement, sécurité & mises à niveau

- ⚙️ **Configuration publique au démarrage** — Les valeurs `NEXT_PUBLIC_*` sont lues par le serveur à l'exécution et injectées dans la page : une seule image publiée fonctionne sur n'importe quel domaine. Corrige #65.
- 📦 **MinIO** — L'image `minio/minio` retirée est remplacée par la version Chainguard ; les volumes existants continuent de fonctionner.
- 🗃️ **Mise à niveau automatique du schéma** — Quinze migrations additives (instantanés de facturation, slugs de catégories, favicon et slogan, limitation des connexions, modèles de prix et de stock). Elles s'exécutent au démarrage comme auparavant.
- 🔒 **Durcissement** — Variables serveur tenues hors des bundles client (SMS, abonnement), vérification de propriété Search Console protégée, remboursements Stripe exclus du chiffre d'affaires.
- 🧪 **Harnais QA** — QA de bout en bout de la boutique avec contrôles HTTP et galerie de fixtures pour emails et PDF ; les affiches de démo ne sont plus capturées pendant la construction de l'image.

> **Note auto-hébergement :** `docker compose pull && docker compose up -d` met à niveau la stack fournie. Les bases existantes migrent automatiquement au démarrage.

---

## [2.2.0] - 24 août 2026

> Couvre aussi les correctifs 2.2.1 et 2.2.2 publiés le même jour.

### 🧾 Facturation électronique

- 📑 **Factures légales à chaque encaissement** — Numérotation, générateur EN 16931, PDF et déclencheurs automatiques ; les remboursements de paiements manuels produisent des avoirs.
- 🔗 **Intégration Super PDP** — Enrôlement OAuth, file de transmission et suivi des événements ; les factures sont transmises dès l'encaissement ; la validation du compte est un état en attente qui se résout seul.
- 📥 **Boîte de réception fournisseurs** — Factures reçues, notifications et synchronisation manuelle ; la configuration en réception seule est un résultat à part entière.
- 🏢 **Clients professionnels** — Saisie du SIREN et de la TVA à la commande ; le régime de TVA de la boutique est synchronisé avec Super PDP.

### 📊 Analytics & tableau de bord

- 📈 **Analyse des ventes** — Page des ventes hiérarchisée, métriques d'activité, meilleurs clients, paiements manuels toujours inclus ; acquisition reliée à l'onboarding.
- 💸 **Virements Stripe** — Historique des virements avec pagination.
- 📱 **Réservations sur mobile** — Actions rapides, tiroir de confirmation, acceptation des demandes et détails du calendrier sur mobile ; filtre par moyen de paiement ; export ZIP groupé des contrats.
- 🏠 **Accueil** — Retraits et retours en retard du jour signalés ; invitations à installer l'application et aux notifications déplacées dans la barre latérale ; raccourci pour le thème.
- 🗂️ **Boutique** — Mode de navigation par catégorie.

### 📄 Licence

- 🔓 **Passage à la GNU AGPLv3** — Louez devient un logiciel libre et open source sous une licence approuvée par l'OSI. Les conditions Apache 2.0 + Commons Clause sont intégralement remplacées.
- ✅ **Usage commercial autorisé** — Faites tourner votre activité de location sur Louez, auto-hébergez-le et modifiez-le, gratuitement et sans restriction sur ce que vous facturez à vos propres clients.
- ↩️ **Copyleft réseau** — Si vous modifiez Louez et le proposez à des tiers via un réseau, vous devez mettre le code source modifié à disposition de ces utilisateurs sous AGPL.
- ™️ **Marque réservée** — « Louez » et le logo Louez restent des marques de Synapsr. L'AGPL couvre le code, pas la marque.
- 🎨 **Ressources tierces inchangées** — Les icônes Nucleo restent hors du périmètre de la licence du dépôt et nécessitent une licence Nucleo valide ; les attributions rembg (MIT) et DIS/IS-Net (Apache 2.0) figurent toujours dans `NOTICE`.

### 🐳 Auto-hébergement

- 🟢 **Node 22** — Image de production passée à Node 22 ; boutons de déploiement en un clic ; guide de contribution avec signature DCO.
- 🗃️ **Deux migrations additives** pour le schéma de facturation électronique, exécutées au démarrage.

---

## [2.1.0] - 4 août 2026

### 📦 Catalogue produit & inventaire

- 🧭 **Parcours produit repensé** — Création et édition plus claires avec des contrôles partagés, des actions persistantes et une fiche produit consolidée.
- 🏷️ **Variantes et catégories de catalogue** — Tailles, couleurs et variantes personnalisées réutilisables, avec classement d'un produit dans plusieurs catégories.
- 🚲 **Inventaire par unité** — Distribution, images, validation de capacité et visibilité des réservations améliorées pour chaque unité.
- 🖼️ **Édition d'image non destructive** — Chaque version importée, améliorée ou détourée reste disponible dans l'historique du produit.
- ✨ **Photo produit par IA** — Amélioration IA optionnelle et détourage en un clic via un worker privé authentifié.

### 📅 Réservations & tableau de bord

- ⚡ **Réservations manuelles plus rapides** — Dates, sélection produit, création client, remises et cautions simplifiées.
- 🗓️ **Planning unifié** — Listes, calendriers et timelines partagent des libellés, filtres, préchargements et informations de disponibilité plus clairs.
- 🔎 **Palette de commandes enrichie** — Recherche des produits, réservations, clients et réglages depuis le tableau de bord.
- ⌨️ **Raccourcis clavier personnalisables** — Configurez les actions du tableau de bord selon votre manière de travailler.
- 📰 **Nouveautés** — Annonces intégrées avec progression de lecture par utilisateur, images et vidéos plein écran.
- 🎨 **Interface harmonisée** — Réglages, fil d'Ariane, navigation, widgets analytics et icônes Nucleo Glass cohérents.

### 🐳 Auto-hébergement, sécurité & mises à niveau

- ✂️ **Image de détourage** — Les tags publient désormais `synapsr/louez-background-removal` avec l'image web ; la stack Compose fournie relie les deux services.
- 🗃️ **Mise à niveau automatique du schéma** — Six migrations additives ajoutent variantes, catégories produit, historique d'images, raccourcis clavier et progression des nouveautés. Elles s'exécutent au démarrage comme auparavant.
- ⚡ **Next.js 16.3** — L'application utilise les cache components et un tracing de production mieux borné.
- 🔒 **Dépendances renforcées** — Les vulnérabilités de production critiques et élevées applicables sont corrigées.
- 📄 **Licence clarifiée** — Louez est décrit comme source-available sous Apache 2.0 avec Commons Clause ; les obligations Nucleo, rembg et DIS/IS-Net figurent dans `NOTICE`.

> **Note auto-hébergement :** utilisez la stack Compose fournie (ou déployez les deux images avec le même tag) pour activer le détourage local. Les bases existantes migrent automatiquement au démarrage. Les icônes Nucleo nécessitent une licence Nucleo valide.

---

## [2.0.0] - 23 juillet 2026

### 🤖 Assistant IA

Louez travaille désormais pour votre boutique en continu — sur votre vitrine comme au téléphone.

- 💬 **Conseiller IA sur la vitrine** — Un assistant de chat 24/7 qui recommande le bon matériel depuis votre catalogue en direct, vérifie la disponibilité réelle aux dates du client, répond aux questions sur vos horaires et conditions, et accompagne les visiteurs jusqu'à la réservation. Briefez-le en langage naturel, comme un nouvel employé.
- 📞 **Réceptionniste vocal IA** — Un assistant qui répond à la ligne téléphonique de votre boutique : produits, prix et disponibilité, prise de demandes de réservation que vous validez depuis le tableau de bord, récapitulatif par SMS, transfert vers un humain. Choisissez sa voix (avec pré-écoute), sa langue (8 disponibles), et s'il répond à tous les appels ou seulement hors horaires.
- ☎️ **Numéros de téléphone dans le tableau de bord** — Recherchez et provisionnez un vrai numéro en un clic, ou branchez le vôtre.
- 🎙️ **Enregistrement des appels** — Optionnel, avec réécoute dans le tableau de bord et annonce de consentement.
- 🎛️ **Un seul panneau de contrôle** — Configurez les deux assistants, réécoutez conversations et appels, voyez lesquels ont mené à une réservation.
- 💳 **Portefeuille de crédits** — Crédits à l'usage, packs, recharge automatique optionnelle, décompte par conversation (cloud).

### 🚀 Auto-hébergement en une commande

Déployer votre propre instance tient désormais vraiment en une commande.

- 📦 **`docker compose up -d`** — Un déploiement complet et autonome : MySQL et stockage objet embarqués, schéma installé automatiquement au premier démarrage, secret généré. Pas de SQL, pas de service externe.
- 🏪 **Mode boutique unique** — L'instance héberge votre boutique, servie à la racine du site, le tableau de bord sous `/dashboard`.
- 🔑 **Connexion par mot de passe** — Créez votre compte admin sans serveur email ; branchez un SMTP plus tard pour les emails sortants.
- 🖼️ **Stockage d'images inclus** — Un bucket MinIO privé servi par l'application, ou votre propre S3.
- ☁️ **Cloud & multi-boutiques inchangés** — Posez `LOUEZ_MODE=platform` pour conserver le routage par sous-domaines et le multi-boutiques.

### ✨ Onboarding & tableau de bord repensés

- 🧭 **Nouveau parcours d'onboarding** — Aperçus en direct, étape de profil, choix du mode de paiement plus clair.
- ⌘ **Palette de commandes** — Nouveau shell du tableau de bord avec palette `⌘K`.
- 📅 **Édition des réservations** — Suivi de disponibilité produit et détection des conflits pendant l'édition.
- 🗺️ **Liens carte de livraison** sur le calendrier.

---

## [1.8.1] - 9 juillet 2026

### 🚲 Inventaire par unité & flotte

Suivez et gérez chaque unité individuelle de votre matériel.

- 🏷️ **Cycle de vie des unités** — Statut séparé en cycle de vie, indisponibilités et disponibilité dérivée.
- 🔧 **Indisponibilité & retrait** — Enregistrez les réparations, retirez des unités, éditez l'indisponibilité en cours depuis les actions de ligne.
- 🩹 **Suggestions de réparation** — Proposez une indisponibilité directement depuis une inspection de retour.
- 🚚 **Interface de gestion de flotte** — Déclaration d'unités simplifiée dans la fiche produit, miniatures dans l'inventaire.
- 🔒 **Fiabilisation de la disponibilité** — Un cœur de disponibilité canonique unique, capacité sensible aux périodes, verrouillage transactionnel des unités.
- 🐳 **Correctif Docker** — L'installation sur base vierge fonctionne dans l'image de production.

---

## [1.8.0] - 2 juillet 2026

### 🎁 Programme de parrainage

Récompensez vos loueurs qui en amènent d'autres.

- 🔗 **Attribution côté serveur** sur l'apex et l'app, avec récompense sur événement qualifiant, registre et clawback.
- 📊 **Hub de parrainage** — Popover « comment ça marche », jauge de réservations offertes dans la sidebar, bannière d'invitation côté filleul.

### 💳 Facturation à l'usage

- 💶 **Nouveau mode de facturation** — Les nouvelles boutiques démarrent en pay-as-you-go ; bascule possible entre abonnement et à l'usage.
- 🎟️ **Réservations offertes** et migration vers Stripe Standard.

### 🔔 Notifications & PWA

- 📲 **Notifications web push** pour le tableau de bord.
- 📱 **PWA installable** — Le tableau de bord s'installe sur l'écran d'accueil.
- ⏰ **Rappels admin** et digest quotidien.

### 🛡️ Assurance Tulip

- 🤝 **Intégration Tulip** — Options d'assurance dans la gestion des réservations, aperçus de devis, backfill des intégrations existantes.

### 📈 Analytics

- 📊 **Suivi d'événements produit** sur le tableau de bord et la vitrine, avec tracking vitrine exempté de consentement.

---

## [1.7.0] - 17 mars 2026

### 🤖 Chat IA du tableau de bord

- 💬 **Assistant de chat IA** dans le tableau de bord, avec historique des conversations et notifications admin.

### 🧩 Intégrations & intégration web

- 🔌 **Serveur MCP** — Serveur MCP authentifié par clé API avec interface dans le tableau de bord.
- 🗓️ **Widget intégrable** — Un sélecteur de dates / calendrier à intégrer sur des sites externes, avec horaires d'ouverture et badges de confiance livraison.

### 💶 Tarification & livraison

- 📈 **Tarifs saisonniers** — Édition en ligne avec calculs multi-périodes et aperçu de courbe tarifaire.
- 🕐 **Plusieurs plages horaires par jour** dans les horaires d'ouverture.
- 🚚 **Modèle de livraison par tronçons** avec option d'adresse de retour différente.
- 🏷️ **Affichage des remises** — Montrez la remise la plus élevée sur les cartes produit.

### 📤 Données & paiements

- 📁 **Export de données** pour paiements, réservations et produits.
- 💳 **Page de paiement intermédiaire** pour éviter l'expiration des sessions Stripe à 24h.

---

## [1.6.0] - 29 janvier 2026

### 🔍 États des Lieux (Rapports de Condition)

Système complet d'inspection pour documenter l'état des équipements au retrait et au retour.

- 📋 **Modèles d'inspection** — Checklists personnalisables par boutique, catégorie ou produit
- 📷 **Documentation photo** — Capturez des photos illimitées avec miniatures et légendes
- ✍️ **Signatures numériques** — Capture de signature client avec suivi IP
- 📊 **Notes de condition** — Échelle à 4 niveaux (Excellent, Bon, Correct, Endommagé)
- ⚠️ **Suivi des dommages** — Signalez les dégâts, ajoutez descriptions et estimations de coût
- 🔄 **Comparaison Départ vs Retour** — Vue côte à côte montrant les changements d'état
- 📄 **Rapports PDF** — Documents d'inspection professionnels
- ⚙️ **Modes configurables** — Inspections Optionnelles, Recommandées ou Obligatoires
- 🌍 **i18n complet** — Les 8 langues supportées

### 🏪 Dashboard Multi-Boutiques

Gérez toutes vos boutiques depuis un seul endroit.

- 📊 **Métriques agrégées** — Chiffre d'affaires, réservations, clients sur toutes les boutiques
- 📈 **Comparaison** — Tableau de performance avec badges plan et indicateurs de croissance
- 📉 **Tendances revenus** — Graphique comparant les boutiques dans le temps
- ⚠️ **Alertes limites** — Avertissements quand les boutiques approchent leurs limites
- 🔗 **Accès rapide** — Lien multi-boutiques dans le sélecteur de boutique

### 🚚 Système de Livraison

Options de livraison flexibles pour vos clients.

- 🎛️ **Trois modes** — Optionnel (choix client), obligatoire, ou inclus (gratuit)
- 📍 **Tarification distance** — Calcul des frais basé sur la formule de Haversine
- 🗺️ **Google Places** — Autocomplétion d'adresse avec géocodage
- 🔒 **Validation serveur** — Recalcul sécurisé des frais empêche la manipulation
- 📄 **Affichage confirmation** — Adresse de livraison affichée sur la page de confirmation

### 💳 Améliorations Paiements

Plus de flexibilité pour collecter les paiements.

- 📨 **Demandes de paiement** — Envoyez des liens de paiement par email/SMS depuis le dashboard
- 🔐 **Autorisation de caution** — Bloquez des fonds sur la carte client sans débiter (capture manuelle Stripe)
- 📊 **Acomptes configurables** — Définissez le pourcentage d'acompte (10-100%) pour les paiements en ligne
- 🔓 **Connexion auto** — Clients automatiquement connectés après paiement

### 📦 Suivi des Unités

Suivez les articles individuels avec des identifiants uniques.

- 🏷️ **Identifiants d'unité** — Numéros de série, plaques d'immatriculation, ou IDs personnalisés
- 📋 **Sélecteur d'assignation** — Assignez des unités spécifiques aux réservations
- 📄 **Contrats PDF** — Unités assignées affichées dans les contrats de location
- 🔢 **Gestion quantité** — Pré-création des slots selon la quantité produit

### ✨ Paramètres & UX

- 💾 **Barre de sauvegarde flottante** — Pilule sticky qui apparaît avec des modifications non sauvegardées
- 🎨 **Animations fluides** — Flou d'arrière-plan et transitions subtiles
- ♿ **Accessibilité** — Attributs ARIA et support motion-reduce
- 🔄 **Réinitialisation** — Annulez les modifications en un clic

### 💰 Mises à jour Abonnements

- 💶 **Nouveaux tarifs** — Pro 49€/mois, Ultra 159€/mois
- 🧾 **Prix HT** — Affichage hors taxes avec calcul automatique Stripe
- 🎫 **Early bird terminé** — Offre de réduction conclue

### 📅 Améliorations Calendrier

- 🔝 **Tri intelligent** — Les produits avec réservations actives apparaissent en premier
- 📊 **Basé sur l'usage** — Trié par quantité réservée pour visibilité rapide

### 🛠️ Outils Développeur

- 🌱 **Script de seed BDD** — `pnpm db:seed --email=dev@example.com`
- 🏪 **4 boutiques test** — Différentes configurations, modes tarifaires, plans
- 📦 **Données réalistes** — Produits, clients, réservations, paiements, analytics
- 🔒 **Sécurité production** — Le script refuse de s'exécuter en production

### 🔧 Autres améliorations

- 📏 **Paliers illimités** — Suppression de la limite à 5 paliers pour les longues durées
- 👤 **Identification PostHog** — Attribution utilisateur pour les replays de session
- 🏢 **Clients professionnels** — Infos entreprise affichées sur le détail réservation

### 🐛 Corrections de bugs

**Sécurité & Validation**

- 🛡️ Validation NaN et plages de coordonnées GPS pour la livraison
- 🔒 Cookie httpOnly pour la sélection de boutique (protection XSS)
- ⚡ Requêtes multi-boutiques parallélisées (fix N+1)
- 💰 Frais de livraison arrondis à 2 décimales

**Compatibilité Email**

- 🖼️ Logos SVG convertis en PNG (Gmail, Outlook, Yahoo)
- 📎 Pièces jointes CID au lieu des data: URIs

**Internationalisation**

- 🌍 50+ clés de traduction manquantes ajoutées sur 8 langues
- 📍 Chemins mal placés corrigés (accessoires, checkout, confirmation)
- 🔤 Chaînes françaises codées en dur remplacées par des appels i18n

**Stripe**

- 💳 Persistance de l'ID client à la création (évite les doublons)

**Routage**

- 🔗 Correction du problème de double-slug sur le routage par sous-domaine
- 🔀 URLs absolues pour toutes les redirections côté serveur

**Interface**

- 📐 Espacement sidebar réduit pour petits écrans
- 🎨 Style des boutons AlertDialog amélioré

### 🗃️ Migrations Base de données

- `0020_closed_impossible_man.sql` — Tables de suivi d'unités
- `0021_add_delivery_fields.sql` — Champs livraison sur les réservations

---

## [1.5.0] - 27 janvier 2026

### 🔒 Renforcement Sécurité

Corrections complètes suite à un audit de sécurité.

- 🛡️ **Content Security Policy** — En-têtes CSP stricts pour tous les services externes
- 🚫 **Protection redirections** — Validation des URL de callback login
- 🔍 **Validation des entrées** — Extraction, validation et anonymisation des IP
- 🖼️ **Whitelist images** — Vérification MIME, limites de taille, prévention path traversal
- 🔐 **Actions renforcées** — Validation des paramètres sur toutes les actions serveur

### 📦 Upload S3

Stockage d'images sécurisé et scalable, remplaçant le base64.

- ☁️ **Endpoint d'upload S3** — Uploads authentifiés, validés et nettoyés
- 🚫 **Base64 bloqué** — Tous les schémas rejettent les data URIs, acceptent uniquement les URLs S3
- 📊 **Indicateurs de progression** — Feedback en temps réel dans tous les formulaires
- 🔒 **Défense en profondeur** — Vérification d'appartenance au store, whitelist MIME

### 📊 Analytics PostHog

Analytics produit pour des décisions data-driven.

- 📈 **Tracking côté serveur** — Utilitaires d'événements backend
- 🖥️ **Tracking SPA côté client** — Capture automatique des pages vues
- 🏪 **Couverture complète** — Dashboard et vitrine instrumentés
- 🔒 **Compatible CSP** — Support reverse proxy pour environnements stricts

### 📍 Google Places API

Autocomplétion d'adresses intelligente pour les boutiques.

- 🔍 **Autocomplétion** — Suggestions d'adresses en temps réel via Places API
- 🗺️ **Géocodage** — Extraction automatique lat/lng depuis l'adresse sélectionnée
- 🧩 **Composants intégrés** — AddressInput et AddressMapModal mis à jour

### 🚀 Onboarding Repensé

Une première expérience plus fluide et localisée.

- 🌍 **Pays & devise** — Détection automatique depuis la locale du navigateur
- 🕐 **Fuseau horaire** — Calculé automatiquement depuis le pays
- 📧 **Locale email dynamique** — Remplace la locale française codée en dur
- ✏️ **Édition du slug** — Génération et édition améliorées
- 🎨 **Thèmes simplifiés** — Clair/sombre uniquement
- ✅ **Corrections validation** — Schémas traduits, traduction des erreurs, fix upload logo

### 🔔 Notifications Discord Admin

Monitoring plateforme en temps réel pour les opérateurs.

- 📡 **17 types d'événements** — Auth, abonnements, paiements, boutiques, réservations, paramètres
- ⚡ **Fire-and-forget** — Ne bloque jamais l'appelant
- 🏷️ **Formatage riche** — Liens boutique, badges plan, contexte événement
- 🔇 **Messages propres** — Suppression des previews de liens

### 💰 Éditeur de Paliers Tarifaires

Configuration des prix plus intuitive.

- 🎯 **Prix cible** — Définissez le prix souhaité, calcul auto de la remise
- 💵 **Coût total** — Définissez le coût total, déduction du prix unitaire
- 📐 **Paliers stricts** — Arrondissement des durées aux paliers définis
- 🔢 **Précision 6 décimales** — Calculs de remise précis
- 👁️ **Aperçu des prix** — Visualisez les prix aux durées courantes (1, 3, 7, 14, 30 jours)

### 🎁 Système de Parrainage

Croissance par le bouche-à-oreille avec suivi et récompenses.

- 🔗 **Codes uniques** — `LOUEZ-{nanoid}` par boutique, persisté par cookie
- 📊 **Page dashboard** — Cartes stats, tableau des filleuls avec badges plan/statut
- 🔄 **Tracking** — Boutiques parrainées liées au parrain lors de l'inscription
- 🎁 **Récompenses** — 3 mois Ultra gratuits pour les parrainages réussis

### ⚙️ Paramètres Repensés

Expérience unifiée avec navigation verticale.

- 📋 **Navigation sidebar** — Barre latérale avec icônes en desktop, dropdown en mobile
- 🛡️ **Paramètres admin** — Configuration des jours d'essai (admins plateforme uniquement)
- ⏱️ **minRentalHours** — Durée minimale de location en heures, claire et explicite

### 🎨 Logo Sombre

Branding adapté au thème pour les documents.

- 🌓 **Upload logo sombre** — Logo séparé pour les fonds clairs
- 🧠 **Résolution intelligente** — Sélection automatique du logo selon le contexte
- 📄 **Appliqué partout** — 14 templates email, contrats PDF, rappels

### ✨ Autres améliorations

- 🔒 **Mises à jour CSP** — Règles pour Gleap, PostHog, Google, fournisseurs S3
- 🗃️ **Migrations BDD** — Précision remises, paliers stricts, jours d'essai, parrainages
- 🌍 **8 langues mises à jour** — Toutes les fonctionnalités traduites (fr, en, de, es, it, nl, pl, pt)
- 🐛 **Corrections de bugs** — Input décimal Firefox, alignement symbole devise, cache taxes

---

## [1.4.0] - 20 janvier 2026

### 🔔 Centre de Notifications

Un hub unifié pour gérer toutes vos communications clients.

- 📬 **Multi-canal** — Envoyez par Email, SMS ou Discord depuis un seul endroit
- ✏️ **Templates personnalisables** — Personnalisez les messages pour chaque événement
- 👁️ **Aperçu en direct** — Visualisez exactement ce que vos clients recevront
- 🌍 **i18n complet** — Les templates s'adaptent à la langue du client

### ⏰ Rappels Automatiques

Ne laissez plus vos clients oublier leur réservation.

- 📤 **Rappels de retrait** — Notifications automatiques avant le début de location
- 📥 **Rappels de retour** — Rappels avant la date de retour prévue
- ⚙️ **Timing configurable** — Définissez le délai en heures par type d'événement

### 📅 Calendrier Enrichi

De nouvelles vues pour gérer votre flotte d'un coup d'œil.

- 📊 **Vue Timeline** — Visualisez toutes les réservations sur une frise horizontale
- 📦 **Vue Produits** — Suivez la disponibilité de chaque unité individuellement
- 🗓️ **Vue mois améliorée** — Les réservations multi-jours s'affichent élégamment
- 🎨 **Polish visuel** — Barres colorées et interactions fluides

### 🏠 Dashboard Repensé

Une page d'accueil intelligente qui s'adapte à votre activité.

- ✨ **UX adaptative** — Layouts différents pour boutiques nouvelles, en croissance et actives
- 📋 **Checklist flottante** — Progression de configuration toujours visible
- 📱 **QR code & partage** — Partagez votre vitrine en un clic
- 👋 **Salutations personnalisées** — Messages de bienvenue selon l'heure
- 🎨 **Gradient animé** — Touche visuelle subtile et moderne

### ✨ Autres améliorations

- 🎨 **Nouveau favicon** — Icône bleue rafraîchie pour les onglets
- 🔵 **Couleur de marque mise à jour** — Bleu primaire affiné (#2b62ef)
- 📊 **Analytics améliorés** — Meilleure intégration Umami & Gleap
- 💬 **Corrections SMS** — Accents et caractères spéciaux fonctionnels

---

## [1.3.0] - 17 janvier 2026

### 💳 Paiements en ligne

Acceptez les paiements directement sur votre vitrine avec **Stripe Connect**.

- 🔗 **Stripe Connect** — Intégration simple pour cloud et auto-hébergé
- 🔒 **Empreinte bancaire** — Autorisez sans débiter, libérez ou capturez ensuite
- 📊 **Suivi des paiements** — Statut en temps réel dans les réservations
- ✨ **Accès instantané** — Liens magiques pour suivre sa réservation

### 📱 Notifications SMS

Contactez vos clients directement sur leur téléphone.

- 📤 **SMS Partner** — Envoi de SMS (autres fournisseurs à venir)
- ⏰ **Rappels** — Notifications automatiques retrait & retour
- 🔗 **Liens d'accès** — Envoyez le lien de réservation par SMS
- 📈 **Limites par plan** — Quotas SMS selon l'abonnement

### 🛒 Accessoires & Ventes additionnelles

Augmentez votre panier moyen.

- 🔗 **Produits liés** — Associez des accessoires aux produits principaux
- 💡 **Suggestions intelligentes** — Affichage sur les pages produits
- ⚡ **Ajout rapide** — Un clic pour ajouter au panier

### 🧾 Gestion des taxes

Gérez la TVA selon vos besoins.

- 📊 **Taux personnalisés** — Définissez votre taux de TVA
- 🏷️ **Par produit** — Taux différent par article
- 👁️ **Mode d'affichage** — Prix TTC ou HT
- 📄 **Factures conformes** — Détail TVA sur les documents

### ✏️ Modification des réservations

Modifiez les réservations sans tout recommencer.

- 📅 **Changer les dates** — Ajustez la période de location
- ➕ **Ajouter des articles** — Produits ou services supplémentaires
- 💰 **Ajustements de prix** — Remises ou suppléments manuels
- ⚠️ **Alertes conflits** — Voyez les problèmes avant d'enregistrer

### 🏢 Clients professionnels

Meilleur support B2B.

- 🏛️ **Profils entreprise** — Raison sociale & numéro TVA
- 📍 **Adresse de facturation** — Distincte de l'adresse du magasin
- 👔 **Types de clients** — Particulier ou professionnel

### 📅 Export calendrier

Synchronisez avec votre agenda préféré.

- 📆 **Flux ICS** — Compatible Google, Apple, Outlook
- 🔄 **Sync automatique** — Mise à jour en temps réel
- 🔑 **Tokens sécurisés** — Régénérez à tout moment

### ✨ Autres améliorations

- 📊 **Analytics Umami** — Statistiques respectueuses de la vie privée
- 🐳 **Migrations auto** — Mises à jour BDD au démarrage Docker
- 💀 **Skeletons de chargement** — Affichage plus fluide
- 🎨 **UX repensée** — Détails réservation, meilleur contraste

---

## [1.2.0] - 15 janvier 2026

### 💼 Abonnements SaaS

Louez Cloud supporte maintenant les plans payants.

- 📊 **Limites par plan** — Produits, réservations, clients
- ⬆️ **Invitations upgrade** — Modales claires à l'approche des limites
- 💳 **Portail de facturation** — Gérez votre abonnement
- 🌍 **Multi-devises** — EUR, USD, GBP
- 🎉 **Early bird** — Réduction de lancement affichée

### 🛍️ Améliorations vitrine

- 👁️ **Aperçu produit** — Vue rapide sans quitter le catalogue
- 📅 **Sélecteur de dates** — Directement dans l'en-tête catalogue
- 🖼️ **Favicon personnalisé** — Votre logo dans l'onglet

### 👥 Gestion d'équipe

- 👤 **Limites collaborateurs** — Taille d'équipe selon le plan
- ⚙️ **Paramètres unifiés** — Tout au même endroit

### ✨ Qualité de vie

- 🖱️ **Glisser-déposer** — Upload d'images par glisser
- ⏰ **Horaires d'ouverture** — Activés par défaut
- 🖼️ **Meilleure gestion logos** — SVG vers PNG pour les PDFs

---

## [1.1.0] - 15 janvier 2026

### 🌍 6 nouvelles langues

Louez parle maintenant **8 langues** !

- 🇮🇹 Italien
- 🇳🇱 Néerlandais
- 🇵🇹 Portugais
- 🇩🇪 Allemand
- 🇪🇸 Espagnol
- 🇵🇱 Polonais

### 🚀 Installation simplifiée

- 🔧 **Config auto BDD** — Les nouvelles installations se configurent seules
- ✉️ **Emails modernes** — Design élégant et brandé
- 🔐 **OAuth amélioré** — Meilleurs messages d'erreur, liaison auto des comptes

### ✨ Qualité de vie

- ⏰ **Délai de préavis** — Les sélecteurs respectent vos paramètres
- 🖼️ **Miniatures produits** — Images dans les réservations manuelles
- 🌙 **Graphiques mode sombre** — Statistiques lisibles partout
- 💱 **Multi-devises** — Utilisez la devise de votre boutique

---

## [1.0.0] - 14 janvier 2026

### 🎉 Version initiale

Première version publique de Louez !

**Fonctionnalités principales**

- 🏢 **Multi-tenant** — Plusieurs boutiques, une installation
- 📦 **Produits** — Catalogue, catégories, tarifs dégressifs
- 📅 **Réservations** — Workflow complet
- 👥 **Clients** — Base de données avec historique
- ✉️ **Emails** — Notifications automatiques
- 📄 **Contrats PDF** — Documents professionnels
- 🎨 **Vitrines** — Sites de réservation personnalisés
- 👥 **Équipes** — Permissions par rôle
- 📊 **Statistiques** — Revenus & insights
- 🌍 **i18n** — Français & anglais

---

<div align="center">

_Pour les instructions de mise à jour, consultez la [documentation](https://louez.io/docs)._

</div>
