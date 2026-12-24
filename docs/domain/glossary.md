# Louez Domain Glossary

Louez is a rental management platform where each store manages its own reservations, customers, payments, accounting-facing exports, and integrations. This context records domain language that must stay clear in product, support, and implementation discussions.

## Language

**Store**:
A rental business workspace that owns its catalog, reservations, customers, payments, settings, and integrations.
_Avoid_: account, shop, merchant account, tenant

**Online Store**:
The public site of a Store: its home page, catalog, contact and legal pages, as customers see them. Edited from the dashboard's full-screen "Boutique en ligne" editor (identity, home, contact, legal pages, search). Its identity fields (name, tagline, description, public contact details) are the ones customers see everywhere, emails and contracts included; the legal and billing identity lives in the Store settings and the legal profile. French UI: "Boutique en ligne".
_Avoid_: storefront (code name only), site vitrine, shop, website

**Customer**:
A person or organization renting equipment from a Store. Identified by email within a Store; the profile's individual-or-business type is only a default offered at the next checkout.
_Avoid_: client, buyer

**Billing identity**:
The individual-or-business identity a Reservation is invoiced under, with the company name and identifiers when it is a business. Captured on the reservation at booking (`billingSnapshot`) and edited only on that reservation, so a later checkout or profile change never rewrites who an existing reservation, its contract, or its invoice is billed to.
_Avoid_: customer type (when talking about a reservation)

**Custom field**:
A piece of information a Store chooses to keep on its Customers beyond what Louez models natively: an identity or tax number, a driving licence, an emergency contact, a shoe size. Each Store defines its own (type, section, whether it is required, sensitive, searchable, shown in the list or printed on the contract); values are stored per Customer, never in Store settings. Anything Louez itself acts on (birth date, origin, creation channel, social links) stays a native column instead. French UI: "Champ personnalisé".
_Avoid_: custom attribute, extra field, metadata, booking attribute (that one belongs to a Product)

**Field template**:
A ready-made set of Custom fields shipped in code, by country (Brazil: CPF/CNPJ, RG) or by activity (ski: height, weight, shoe size), that a Store adopts in one click. Adoption copies the fields into the Store, keyed so that adopting twice adds nothing; from then on they are ordinary Custom fields the Store can rename, reorder or archive. French UI: "Modèle de champs".
_Avoid_: preset, form template, inspection template

**Payment processor**:
The service whose hosted page a Customer pays a Store on: Stripe through Louez's own Stripe Connect, or one the Store connected with its own key (Mollie, PayPal, Tap). One at a time opens a Store's new payments, and another may take its deposits (`stores.deposit_processor`), which Swikly does and nothing else. French UI: "Processeur de paiement".
_Avoid_: payment provider, PSP, gateway, integration

**Reservation payment**:
A payment made by a Customer for a Store reservation.
_Avoid_: Louez sale, platform payment

**Stripe fee**:
A fee charged by Stripe on a Reservation payment.
_Avoid_: Louez commission, platform commission

**Louez commission**:
A per-reservation fee charged by Louez to a Store, metered through the pay-as-you-go ledger (`platform_fee`) and billed monthly. It is charged on reservations, never itemized on a Store's Invoices to its Customers.
_Avoid_: Stripe commission

**Billable reservation**:
A Reservation in status `confirmed`, `ongoing` or `completed`, the statuses the Louez commission is charged on. `billable_at` records the first time it entered them; `withdrawn_at` records when a cancellation took it out. A rejected or declined reservation was never billable.
_Avoid_: paid reservation (a billable reservation may be unpaid), confirmed (alone)

**Prepared reservation**:
A confirmed Reservation the team marked ready for pickup, apart from its status: `prepared_at` records when, `prepared_by` who. It is the Store's choice (`reservationPreparationEnabled` in its reservation rules, off by default); turned off, the mark is hidden and kept. A change of its lines, assigned Units, dates or a required field of its Customer or of its rented Units (custom or native) before pickup clears it, with the reason in the reservation's history; once picked up, the mark stays as history. It never blocks a pickup: the dashboard only warns. French UI: "Préparée".
_Avoid_: ready (alone), packed, ready for pickup as a status

**Test reservation**:
A Reservation a store owner makes on their own Online Store to see the whole journey, from the customer's side then the dashboard's: payment is simulated, nothing is charged, and the customer's and the store's messages (its e-mails) go to that owner alone, tagged "Test", with no text message. Separately, the instance's admin Discord webhook (`DISCORD_ADMIN_WEBHOOK_URL`) gets its reservation and payment lines, tagged `[TEST]` and with no take. It holds no stock, is never a Billable reservation, stays out of every figure, export, calendar and reminder, and only a person in the dashboard sees it, with a "Test" badge. A Store has at most one; it is deleted in one click or after 7 days. Its Customer is a test customer, seen by the same people. Stored as `reservations.is_test` and `customers.is_test`. French UI: "Réservation test".
_Avoid_: demo reservation, sandbox, fake booking

**Archived reservation**:
A closed Reservation (`completed`, `cancelled`, `rejected` or `declined`) the store took out of its daily list, its calendar and its planning, to keep them to the work at hand. Its status, amounts, payments, deposit, refunds, documents and history stay as they were, and the customer's page, the exports, the invoices, the statistics, the API and the agents still read it; the reservations' Archive page lists them, by search and by the year the rental starts. It enters the archive only when nothing about its money is open: no balance due, no deposit held, no refund on its way. Restored, it is back where it was. Stored as `reservations.archived_at`. French UI: "Réservation archivée".
_Avoid_: deleted, hidden, closed (alone)

**Signing link**:
The page a member hands the Customer to sign one document of a Reservation themselves: its contract, or its departure or return inspection report once the team completed it. Scanned from its QR code, or opened on any device, a member's signed-in one included, it holds its own credential and never a member's session, shows that document and nothing else of the dashboard, in the language the customer picks. It opens for 15 minutes, once: the signature, a revocation or a newer link for the same document closes it. It records who created it. Stored as `signing_links`, its secret only as a hash. French UI: "Lien de signature".
_Avoid_: signature URL, in-store signing, magic link

**Signed version**:
The PDF of a contract or an inspection report as the Customer signed it, kept byte for byte with the fingerprint of the document it shows (`content_hash`), who signed, when, how and, when signed on one, through whose Signing link. Every signature makes one, whether given on a Signing link, at checkout, from the customer's account or on the payment page. Nothing rewrites it: downloads serve it as it is, and a change of the contract's terms after the signature (an extension, a new line, a new price) makes the contract "changed since signing" until the customer signs version 2, beside version 1; an inspection report corrected after its signature is signed again the same way. A signature recorded before Louez kept them becomes version 1 only from the one PDF stored after it; without one, Louez says the signed version was not kept, and never makes one up. Such a signature covers the terms it was given on, recorded when Louez started keeping signed versions: a later change asks for version 2 the same way. Only what the document prints counts: a custom field the contract does not show never asks for a new signature. Stored as `documents` rows with a `version`. French UI: "Version signée".
_Avoid_: regenerated contract, signed copy

**Platform billing**:
Louez billing its Stores: the Louez commission, plans, top-ups, referral rewards and month-end invoices. On only when `LOUEZ_BILLING=cloud` (Louez Cloud); a self-hosted instance, single-store or multi-store, bills no Store, writes no billing rows, gives every Store every feature without a plan limit, and has no plan, billing, referral or platform-admin page.
_Avoid_: payments (a Customer paying a Store), Stripe Connect

**Card gate**:
The refusal of a step that would make a new Reservation billable while the Store's billing policy says it is not taking reservations: an unpaid balance at its limit, an overdue payment, or a suspension. A missing card alone never closes it. Only with Platform billing through the billing service; a completed payment, drafts, quotes, pick-ups, returns and cancellations always go through. Customers see only that the Store is not taking reservations online, and how to contact it.
_Avoid_: block, paywall

**Hosting identity**:
Who hosts an instance (`LOUEZ_HOSTED_BY`): unset when the operator hosts it, `lumycloud` for Louez Cloud. It decides the storefront legal notice's hosting line and whether the dashboard asks for a G2 review and a GitHub star. Neither Platform billing nor the deployment mode (`LOUEZ_MODE`) decides it.
_Avoid_: cloud mode, platform mode

**Offer for new Stores**:
The built-in pay-as-you-go ladder and free-reservation allowance (`PAYG_FREE_RESERVATIONS`) written onto a Store's subscription when Louez's own billing creates the Store, with Platform billing on. A Store then pays what its own subscription says, so changing the offer never reprices it.
_Avoid_: default pricing, platform default

**Pricing version**:
The pricing model a Store's Louez commission follows (`subscriptions.pricing_version`); the Store's own numbers are stored next to it. The values are defined on the `PricingVersion` type in `packages/types`.
_Avoid_: plan, tier, price list

**Accounting export**:
A file exported from Louez that summarizes operational or payment data for a Store.
_Avoid_: invoice, bill

**Invoice (Facture)**:
An immutable legal billing document issued by a Store (as legal seller) to a Customer for a paid reservation, generated by Louez on the Store's behalf and transmitted electronically through the Store's PDP.
_Avoid_: accounting export, receipt, bill, contract

**Credit note (Avoir)**:
An invoice-class document that reverses all or part of a previously issued Invoice, produced automatically when a refund or cancellation follows invoicing. An Invoice is never edited or deleted; it is only corrected by a Credit note.
_Avoid_: refund (the payment operation), negative invoice, cancelled invoice

**Provider**:
An external service or internal module that Louez can connect to for a specific capability.
_Avoid_: Type, app, plugin

**Workflow**:
A business process that an integration participates in, such as synchronizing reservations to calendars or quoting insurance.
_Avoid_: Category, provider type

**Integration Category**:
A catalog grouping that helps stores discover providers by business purpose.
_Avoid_: Integration type

**Integration**:
The activation of a provider capability for a specific store.
_Avoid_: Provider, connection

**Connection**:
The technical link between a store integration and a provider account or credentials.
_Avoid_: Account, login

**Enabled Integration**:
An integration that the store wants Louez to use for its business workflow.
_Avoid_: Connected integration

**Connected Integration**:
An integration with valid provider credentials or account linkage.
_Avoid_: Enabled integration

**Configured Integration**:
An integration whose minimum business settings are complete.
_Avoid_: Connected integration

**Sync**:
The business process that propagates Louez data to or from a connected provider.
_Avoid_: Export, connection

**Calendar Export Sync**:
A one-way calendar sync that writes Louez reservations to a provider calendar.
_Avoid_: Calendar import, availability sync

**ICS Calendar Provider**:
A calendar provider that exposes a subscription link rather than an OAuth connection.
_Avoid_: Google Calendar sync, connected calendar

**Calendar Destination**:
A calendar target inside a calendar provider where reservation events are synchronized.
_Avoid_: Calendar integration, calendar account

**Cancelled Reservation Visibility**:
A calendar workflow setting that controls whether cancelled or rejected reservations remain visible in the calendar.
_Avoid_: Cancelled sync, cancellation export

**Reservation Logistics**:
The pickup and return route of a reservation, including whether each leg happens at a store location or at an address.
_Avoid_: Delivery option, calendar location

**Calendar Event Availability**:
A provider calendar event setting that controls whether an exported reservation blocks the provider calendar owner's time.
_Avoid_: Reservation availability, product availability, status

**Calendar Event Visibility**:
A provider calendar event setting that controls who can see exported reservation details in the provider calendar.
_Avoid_: Status, connection visibility

**Provider Event Color**:
A provider-specific visual marker used to approximate Louez reservation status colors in external calendars.
_Avoid_: Louez design token, reservation status

**Referral Program**:
The program by which an existing Store invites new Stores to Louez, granting a reward to both sides when a referral qualifies.
_Avoid_: affiliate program, parrainage

**Affiliate Program**:
A future extension of the Referral Program open to external promoters who are not Store owners.
_Avoid_: referral program

**Referrer**:
An existing Store (acting through its owner) that recommends Louez to a prospective Store.
_Avoid_: parrain, affiliate, ambassador, sponsor

**Referred Store**:
A new Store that signed up to Louez through a Referrer's referral.
_Avoid_: filleul, lead, invitee

**Referral Reward**:
The benefit granted because a referral reached its Qualifying Event. It splits into a Referrer Reward and a Referred Reward.
_Avoid_: commission, bounty, payout

**Referrer Reward**:
The Referral Reward granted to the Referrer.
_Avoid_: commission, Louez commission

**Referred Reward**:
The Referral Reward granted to the Referred Store as a sign-up incentive.
_Avoid_: welcome discount, promo code

**Qualifying Event**:
The Referred Store's first online (Stripe) Reservation payment from a real Customer at or above a configurable minimum amount (€20 at launch). It gates the Referrer Reward. The Referred Reward is granted earlier, at sign-up, and does not wait for the Qualifying Event.
_Avoid_: conversion, signup, validation, first reservation (a manual reservation does not qualify)

**Referral Guardrail**:
A rule that protects the Referral Program from abuse. Self-referral block and reward clawback are always on (they enforce correct data); the minimum qualifying amount and the per-Referrer monthly cap are tunable and start permissive.
_Avoid_: fraud check, limit

**Free Reservation**:
A reservation whose Louez commission is waived, drawn from a Store's granted free-reservation allowance. Only carries value for a pay-as-you-go Store, since a subscribed Store pays no per-reservation fee.
_Avoid_: free trial, discount, promo, gift

**Unit**:
A single physical item a Store owns, individually tracked under a Product with its own identifier. French UI: "unité".
_Avoid_: article, asset, stock item, item

**Unit Lifecycle Status**:
The merchant-set long-term state of a Unit: active (in the Store's fleet) or retired. Independent from short-term unavailability and from rental activity.
_Avoid_: unit status (alone), availability, lost status, sold status

**Retirement**:
The reversible act of removing a Unit from the fleet, recorded with a date and a reason (sold, lost, broken, other). A retired Unit keeps its identifier and full history and can be reinstated.
_Avoid_: deletion, archiving

**Downtime**:
A merchant-declared period during which a Unit is not rentable, with a reason (such as maintenance or repair) and an optional end. A Unit can have many Downtimes over its life; availability returns automatically when a Downtime ends.
_Avoid_: maintenance status, blocked period, unavailability flag

**Unit Operational State**:
The rental state of a Unit derived from its reservations (such as reserved, rented out, overdue). Never set by hand.
_Avoid_: status, checked out

**Unit Event**:
An append-only record of something that happened to a Unit (created, downtime declared or closed, retired, reinstated, assigned, unassigned), with the acting user and time. The source of the Unit's history timeline.
_Avoid_: log, audit row, activity

**Preparation sheet**:
The printable page of one Reservation that the team takes to the stock before a handover: when and where the goods go out and come back, the Customer, each line with its options and quantity, the Units assigned and those still to assign, the accessories that go with it, what was recorded for each rented Unit, and the notes. Read from what the Reservation already holds, never stored; sensitive Custom fields are never on it. French UI: "Fiche de préparation".
_Avoid_: printout, picking list, delivery note (bon de livraison), contract

**Pricing kind**:
The discriminant that decides how a Product's price is computed: duration (price is a function of rental duration) or fixed. French UI: "mode de tarification".
_Avoid_: pricing type, price type, product type

**Fixed price (Forfait)**:
A Pricing kind where the price is a flat amount per product unit per reservation, independent of rental duration — for example a bike-cleaning service. A fixed-price Product is a full catalog Product: it can carry a deposit and be an accessory of another Product. Its inventory lifecycle is determined separately by its Stock kind. French UI: "forfait".
_Avoid_: flat fee, service fee, fixed pricing mode (pricing mode is the legacy hour/day/week unit)

**Stock kind**:
The discriminant that decides whether and how Louez controls a Product's quantity through a reservation: returnable, consumable, or untracked. It is independent from Pricing kind. French UI: "type de stock".
_Avoid_: product type, inventory type, consumable flag

**Returnable stock**:
A Stock kind for Products that come back after a reservation. Availability depends on the selected rental window, and the owned quantity is not permanently reduced when a reservation is confirmed. French UI: "stock retournable".
_Avoid_: rental product, reusable type

**Consumable stock**:
A Stock kind for Products that are used up. Quantity means stock currently on hand, confirmation decrements it, cancellation or rejection restores it, and completion leaves it consumed. Availability has no time dimension. French UI: "consommable".
_Avoid_: disposable product type, service

**Partial return**:
Part of an ongoing reservation's Returnable stock given back before the rest: a quantity, a tracked Unit, or both, from one or several lines in one action. It frees that stock from its return plus the turnover buffer, and changes no price and no deposit; the store may undo it while the reservation is ongoing. The full return still closes the reservation. French UI: "retour partiel".
_Avoid_: early return, partial completion, partial refund

**Untracked stock**:
A Stock kind for Products whose quantity Louez does not control, such as a bike-cleaning service. Reservations never reserve, consume, or restore a quantity for the Product. Reservation dates and other booking rules still apply, and a required accessory with finite stock can still limit it. French UI: "sans suivi de stock".
_Avoid_: infinite stock, unlimited capacity, service product type

**Deposit return deadline**:
The number of calendar days after a Reservation is marked returned within which a Store gives back the deposit it collected (`settings.depositReturnDeadlineDays`, off by default). Past it, what is left to give back is overdue: the reservation shows it, and so does the inbox (`deposit_return_overdue`). Louez never refunds nor records a return on its own. Turning it off hides the follow-up and deletes nothing. French UI: "Délai de restitution des cautions".
_Avoid_: refund deadline, deposit expiry (that is a card hold's)

**Card imprint**:
A deposit where the Payment processor registers the Customer's card, and nothing is blocked nor debited (`imprint` in `DepositKind`). The Store may charge what it keeps after the return, and the card may then refuse. French UI: "Empreinte de carte".
_Avoid_: hold (the card's funds are blocked there), saved card (Stripe Connect's, kept from the rental's payment)

**Deposit left to return**:
What a Store still owes a Customer of the deposit it collected, read from the reservation's payments: the deposit received by hand, paid online on the store's own processor or captured from a card hold, less what was given back or refunded and the damages the Store takes from it. A card hold that was never captured is never part of it: it is released, not returned. French UI: "Reste à rendre".
_Avoid_: deposit balance (it reads as the card hold too)

## Relationships

- A **Store** receives **Reservation payments** from **Customers**.
- A **Store** defines its own **Custom fields**; a **Customer** holds at most one value per Custom field.
- A **Field template** is only a starting point: once adopted, its **Custom fields** belong to the Store and no longer follow the template.
- A sensitive **Custom field** is masked on the record, left out of exports unless the owner opts in, and never read back to the AI assistant or MCP; it is still printed on the contract when the Store flags it for that.
- A **Store** has exactly one **Online Store**; the dashboard edits it in one place, and only the Store settings keep what is not shown to customers (booking rules, company, hours, payments).
- A **Reservation payment** can produce **Stripe fees**.
- A **Deposit return deadline** follows only the **Deposit left to return**: a card hold still held has its own expiry, which the inbox shows as `deposit_expiring`.
- A **Stripe fee** is charged by Stripe, not by Louez.
- A **Louez commission** is distinct from a **Stripe fee** and is currently not charged on Reservation payments.
- An **Accounting export** can help reconcile payments, but it is not an invoice from Stripe or Louez.
- A **Store** can have many **Integrations**.
- A **Provider** can be activated by many **Stores**.
- A **Provider** is declared in code and reviewed through normal project changes.
- An **Integration Category** groups one or more **Providers**.
- A **Workflow** owns the domain behavior shared by providers that solve the same business process.
- An **Integration** can have zero or one **Connection**.
- A **Sync** belongs to an **Integration**.
- A **Store** has at most one **Integration** per **Provider**.
- A calendar **Integration** synchronizes to one primary **Calendar Destination**.
- A **Calendar Export Sync** writes reservations from Louez to the provider and does not block Louez availability from provider events.
- A calendar **Integration** can choose whether cancelled and rejected reservations remain visible in the **Calendar Destination**.
- The **ICS Calendar Provider** belongs to the calendar category but does not require a provider account connection.
- Only store owners manage **Integrations** and provider **Connections**.
- Native store behavior belongs to **Store** settings; provider integration state belongs to **Integration** records.
- Louez reservations are the source of truth for calendar export sync.
- A **Referrer** can refer many **Referred Stores**; a **Referred Store** has at most one **Referrer**.
- A **Referral Reward** is granted only after the **Referred Store** reaches its **Qualifying Event**.
- A **Referrer Reward** is granted at most once per **Referred Store** (one-time, not recurring).
- A single qualified referral can produce both a **Referrer Reward** and a **Referred Reward**, granted at different times: the **Referred Reward** at sign-up, the **Referrer Reward** at the **Qualifying Event**.
- A **Referral Reward** is distinct from a **Louez commission** (a fee Louez charges) and from a customer-facing promo code.
- A **Referrer Reward** is denominated in **Free Reservations** when the Referrer is pay-as-you-go, or in account credit when the Referrer is subscribed.
- A **Referred Reward** is always denominated in **Free Reservations**, since a Referred Store starts pay-as-you-go.
- A Product tracks stock either by quantity (bulk) or by **Units**; both kinds appear in the inventory view.
- A **Downtime** applies to a single **Unit**, never to a bulk quantity.
- A **Partial return** gives back a tracked **Unit** one by one, and a line's quantity no Unit names in bulk; a Unit given back damaged may start a **Downtime** at once.
- A **Unit**'s availability at a date requires: lifecycle in the fleet, no **Downtime** covering the date, and no overlapping reservation.
- A **Unit Operational State** is derived from reservations and is never merchant-set.
- Declaring a **Downtime** or a **Retirement** never cancels a reservation: conflicting reservations are surfaced for reassignment to another Unit or left for the merchant to handle.
- Assigning a **Unit** to a reservation is optional and merchant-driven; reservations consume product quantity even when no Unit is assigned, so a Unit's **Unit Operational State** only reflects reservations it is assigned to.
- A return inspection rated damaged on an assigned **Unit** can suggest declaring a repair **Downtime**; the suggestion is never applied automatically.
- Inventory management (Downtimes, Retirement, assignment) is open to all team members, owners and members alike.
- A Product has exactly one **Pricing kind** and one **Stock kind**. These axes are orthogonal, except that **Consumable stock** requires a **Fixed price**.
- **Untracked stock** can use either Pricing kind, cannot track individual Units, and has no stock quantity or utilization rate in Louez.
- A **Fixed price** Product ignores pricing tiers, seasonal pricing, and duration limits, while its deposit remains supported.

## Example Dialogue

> **Dev:** "Should we generate a Louez commission invoice for this Store?"
> **Domain expert:** "No. Louez does not charge commissions on reservations; the Store needs help finding Stripe fee documents or reports."

> **Dev:** "Should Google Calendar be an integration or a connection?"
> **Domain expert:** "Google Calendar is the provider. The store's activated Google Calendar setup is the integration. The OAuth account link is the connection."

> **Dev:** "Should we add Google Calendar tokens to the store settings?"
> **Domain expert:** "No. Store settings describe native Louez behavior. Provider state belongs to the integration."

## Flagged Ambiguities

- "Factures Stripe des commissions" was used to describe fees paid on online payments. Resolved: these are **Stripe fees**, not **Louez commissions**.
- "type" was used to describe calendar, insurance, and provider-specific behavior; resolved: use **Integration Category** for catalog grouping and **Provider** for the connectable service.
- "account" can mean a Louez user, a customer, or an external provider account; resolved: use **Connection** when discussing provider credentials or OAuth state.
- Multiple Google Calendar accounts or calendars for one store are out of scope for the first integration model; resolved: keep one **Integration** per **Store** and **Provider**, and model the target calendar as a **Calendar Destination**.
- "enabled" and "connected" were easy to conflate; resolved: **Enabled Integration** is product intent, **Connected Integration** is provider access, and **Configured Integration** is business readiness.
- The existing Tulip integration stores legacy state inside **Store** settings; resolved: migrated integrations use dedicated integration records while compatibility code reads legacy settings during transition.
- Calendar, insurance, and future groups should not drive persistence by themselves; resolved: **Integration Category** is for discovery UX, **Provider** is the connectable service, and **Workflow** owns shared domain behavior and persistence.
- Providers are not managed dynamically from the database; resolved: **Providers** are static code contributions, while **Integrations** are store-specific database records.
- Google Calendar should not ask stores to choose an existing calendar in the first version; resolved: Louez creates a dedicated **Calendar Destination** for the store.
- Cancelled and rejected reservations should not disappear unconditionally from calendar workflows; resolved: calendar integrations include **Cancelled Reservation Visibility** from the first version.
- Calendar provider events should not affect Louez availability in the first version; resolved: the first calendar workflow is **Calendar Export Sync**, one-way from Louez to the provider.
- The existing ICS link should stay discoverable in integrations; resolved: model it as the **ICS Calendar Provider** in the calendar category, with subscription-link behavior instead of OAuth connection behavior.
- Calendar sync retry should stay workflow-specific in the first version; resolved: use calendar event mapping records as the durable outbox instead of introducing a generic integration job queue.
- Reservation changes should enqueue calendar export through a single domain function; resolved: call the function from reservation mutations instead of using database triggers.
- Calendar event content should match the existing ICS export in the first version; resolved: Google Calendar sync uses the same reservation details unless a later product setting changes that explicitly.
- Calendar backfill should be bounded; resolved: sync ongoing reservations, future reservations for 12 months, and past reservations from the last 30 days by default.
- Provider credentials require application-level encryption; resolved: OAuth/API secrets are stored server-side encrypted with a dedicated integration encryption key and key version.
- Google Calendar authorization is not Louez authentication; resolved: provider OAuth flows for integrations are separate from sign-in flows and bind explicitly to a store owner.
- Provider clients should stay narrow; resolved: use a typed local Google Calendar client for the first implementation and defer a richer calendar provider abstraction until another provider needs it.
- Calendar disconnect should be conservative; resolved: stop sync and remove credentials while keeping existing provider events by default, with explicit optional cleanup.
- Managing integrations exposes external provider access and customer data; resolved: integration management is owner-only in the first permission model.
- "commission" could mean the fee Louez charges on reservations or the reward paid to a referring Store; resolved: **Louez commission** stays the reservation fee, and the referral payout is a **Referrer Reward**, never a "commission".
- The legacy `productUnits.status` enum (available/maintenance/retired) conflated three ideas; resolved: split into **Unit Lifecycle Status** (merchant-set), **Downtime** (dated, with reason), and **Unit Operational State** (derived from reservations, never merchant-set).
- "indisponible" could mean a retired unit, a unit under repair, or fully-booked stock; resolved: **Retirement** for leaving the fleet, **Downtime** for temporary unavailability, and plain unavailability for booked-out stock.
- "archived" (Product status) and "retired" (Unit) are different lifecycles; a Product can stay active while some of its Units are retired.
- "inventaire" vs "stock" in French UI; resolved: "Inventaire" names the global fleet view, "stock" stays a quantity.

---

## Related

- [Architecture Reference](../ARCHITECTURE.md) — Stack and core domain model
- [Reservation invariants](reservation-invariants.md) — the rules of stock, money and status every reservation writer holds
- [Integrations Architecture](../integrations/architecture.md) — Provider, integration, connection, and workflow boundaries
- [ADR 0002](../adr/0002-referral-attribution-shared-cookie.md) — Referral attribution through the shared `.louez.io` cookie
- [ADR 0003](../adr/0003-referral-reward-non-cash.md) — Referral rewards as non-cash account value
