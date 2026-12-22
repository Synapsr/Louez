# First store release

What the first App Store and Google Play release needs, in order. The build
commands and profiles are in the [README](../README.md#builds-and-releases-eas).

## Accounts and settings (done once, by someone with the accounts)

1. **Expo**: in `apps/mobile`, run `eas init` under the `lumy` organisation,
   then set the project id as the EAS environment variable `EAS_PROJECT_ID`
   (push tokens need it).
2. **Apple** (team `3RZSUHDN87`): App ID `io.louez.app` with Push
   Notifications and Associated Domains; an App Store Connect record named
   "Louez"; the APNs key on Expo (`eas credentials`).
3. **Google**: a Play Console app `io.louez.app`; a Firebase project with an
   Android app `io.louez.app`, whose `google-services.json` goes in the EAS
   file variable `GOOGLE_SERVICES_JSON` (never committed); the FCM v1
   service account key uploaded to Expo. After the first upload, copy the
   **Play App Signing** SHA-256 (and the upload key's) into the server's
   `NATIVE_APP_ANDROID_SHA256`.
4. **Server** (`app.louez.io`): `NATIVE_APP_IOS_APP_IDS=3RZSUHDN87.io.louez.app`,
   `NATIVE_APP_ANDROID_PACKAGE=io.louez.app`,
   `NATIVE_APP_ANDROID_SHA256=<sha256,…>`, and `EXPO_ACCESS_TOKEN` with
   Expo's push security turned on for the project (without it, anyone who
   learns a phone's push token can send it a notification); run the database
   migrations (`0131` to `0135`: push registrations, push deliveries, AI
   consents). Check that
   `/.well-known/apple-app-site-association` and
   `/.well-known/assetlinks.json` answer.
5. **Reviewer account**: a demo store with products, customers and a few
   reservations (one pending request), signed in with e-mail and
   **password**: reviewers do not receive e-mail codes.
6. **Builds**: first a test build against preprod, which needs the same
   server settings on `app.louez.app`:
   `eas build --profile testflight --platform ios --auto-submit` sends it to
   TestFlight (internal testers; never submit it for review). Then
   `pnpm config:check` must show `https://app.louez.io` for `production`;
   then `eas build --profile production --platform all` and `eas submit`
   (Google Play: internal track first).
7. **Website**: store badges, the `SoftwareApplication` structured data, and
   a link to the account-deletion page, `https://app.louez.io/account/delete`
   (public: how to delete an account, what is kept and for how long; it is the
   URL Google Play asks for). Update any page that says Louez only runs in the
   browser.

## Store listing — French (source text)

- **Nom (App Store, 30)** : Louez : gestion de location
- **Sous-titre (30)** : Réservations et planning
- **Titre Google Play (30)** : Louez : gestion de location
- **Description courte Google Play (80)** : Vos réservations, votre planning et vos clients, dans votre poche.
- **Texte promotionnel (170)** : Chaque nouvelle réservation arrive en notification. Acceptez-la, préparez le départ et faites l'état des lieux depuis votre téléphone.
- **Mots-clés (100)** : location,loueur,réservation,planning,matériel,vélo,ski,outillage,caution,état des lieux,contrat
- **Description** :

  Louez, le logiciel de location qui s'adapte à votre métier, dans votre poche.

  Retrouvez votre tableau de bord Louez sur votre téléphone : vos réservations en ligne et au
  comptoir, votre planning, vos clients et vos produits, au même endroit.

  • Une notification à chaque nouvelle réservation.
  • Acceptez ou refusez une demande en un geste.
  • Le planning du jour : départs, retours, retards.
  • Une réservation au comptoir, un nouveau client ou un produit en quelques secondes.
  • L'état des lieux avec l'appareil photo, le contrat signé sur l'écran.
  • Contrats, factures et rapports en PDF, à ouvrir ou partager.
  • Le lien de votre boutique en ligne, à partager où vous voulez.

  L'application est faite pour les loueurs qui utilisent Louez : vélos, ski, outillage,
  événementiel, nautique, photo-vidéo, puériculture… Pas encore de boutique ? Créez-la en
  2 minutes, depuis l'application.

## Store listing — English

- **Name**: Louez: Rental Management
- **Subtitle**: Bookings, planning, customers
- **Google Play short description**: Your bookings, planning and customers, in your pocket.
- **Promotional text**: Every new booking arrives as a notification. Accept it, prepare the
  pick-up and do the check-in inspection from your phone.
- **Keywords**: rental,rent,booking,planner,equipment,bike,ski,tools,deposit,inspection,contract
- **Description**:

  Louez, the rental software that fits your trade, in your pocket.

  Your Louez dashboard on your phone: online and walk-in bookings, your planning, your customers
  and your products, in one place.

  • A notification for every new booking.
  • Accept or decline a request with one tap.
  • Today's planning: pick-ups, returns, late items.
  • A walk-in booking, a new customer or a product in seconds.
  • Check-in inspections with the camera, contracts signed on screen.
  • Contracts, invoices and reports as PDFs, to open or share.
  • Your online store's link, ready to share anywhere.

  Made for rental businesses using Louez: bikes, ski, tools, events, water sports, photo and
  video, baby gear… No store yet? Create one in 2 minutes, right from the app.

The other dashboard languages are translated from the French text.

## App Review notes (App Store Connect → App Review Information)

The reviewer account is a permanent production account, never deleted or reset between
reviews, whose store is filled once with products, customers and a few reservations (one of
them a pending request); the demo seed script is for development only. Its password is a
permanent one, set before the submission: never a temporary password (that forces a change at
the first sign-in), never rotated, and the sign-in asks for no e-mail code.

> Louez is a management tool for rental businesses (bike, ski, tool rental shops…). The app is
> the mobile companion of our web service at louez.io: store owners manage their bookings,
> planning, customers and products, and get a notification for each new booking.
> Demo account: `<email>` / `<password>`. On the sign-in screen, tap "Use a password", then
> enter the e-mail and the password: no e-mail code is needed.
> There is no purchase in the app. Louez plans, AI credits and phone numbers are not sold or
> advertised in the app (guideline 3.1.3(f)): when a feature is not included or a balance runs
> out, the app states it, with no price and no link to buy. Payments the store receives from its
> own customers for physical rentals go through Stripe Connect (guideline 3.1.3(e): physical
> goods and services used outside the app).
> AI and voice features: the assistant and the product photo enhancement use the AI credits the
> store already has. The voice agent can be set up and managed in the app with a phone number
> the store already has; renting a new number is not offered in the app.
> Account deletion: Menu → My account (the row with the account's e-mail) → Delete account. It
> is also available at https://app.louez.io/account/delete, reachable from the first setup
> screens before any store exists.

## Privacy (App Store labels, Google Play Data safety)

**Privacy policy URL** (App Store Connect → App Privacy, Play Console → Store settings):
`https://louez.io/en/legal/privacy-policy`, louez.io's policy, the only one of Louez Cloud. Its
section on the app is what the labels below must match. `https://app.louez.io/privacy` and the
links of the sign-in page and the AI consent lead there too, in the user's language
(`apps/web/lib/legal/privacy-policy.ts`); the app opens it in its in-app browser.

What the app sends, as the code stands. "Linked" means tied to the user's Louez account. Nothing
is used for tracking (no data combined with other companies' data for ads, none sold, no data
broker), so no App Tracking Transparency prompt. Every recipient below acts for Louez (a service
provider), so for Google Play nothing is "shared"; it is all "collected". Data is encrypted in
transit (HTTPS only), and the user can delete their account in the app (Menu → Mon compte →
Supprimer mon compte).

| Data (App Store type / Google Play type)                                                 | What exactly                                                                               | Purpose                                                       | Linked | Tracking | Who receives it                                                                                                                                                                                           |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------- | ------ | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Name, e-mail, phone (Contact info / Personal info)                                       | The store owner's account details                                                          | App functionality (account), Analytics, Developer's marketing | Yes    | No       | Louez servers; PostHog (identify: id, e-mail, name); Gleap (identity, for support); fromHello CRM, server side (sign-in event with the owner's e-mail, store events without any renter or invitee detail) |
| User ID (Identifiers / Personal info: user IDs)                                          | The Louez user id                                                                          | App functionality, Analytics                                  | Yes    | No       | Louez servers; PostHog; Gleap; fromHello                                                                                                                                                                  |
| Device ID (Identifiers / Device or other IDs)                                            | The device's push token (Expo token, APNs or FCM underneath)                               | App functionality (notifications)                             | Yes    | No       | Louez servers; Expo push service; Apple (APNs) or Google (FCM)                                                                                                                                            |
| Other people's contact info (Contact info / Personal info: name, e-mail, phone, address) | The store's customers, entered or read by the owner                                        | App functionality                                             | Yes    | No       | Louez servers; the AI provider only after the user's consent and when a question needs it (see AI below); push notifications carry a customer's name in their text (Expo, APNs, FCM)                      |
| Photos (User content / Photos)                                                           | Product and inspection photos, signatures                                                  | App functionality                                             | Yes    | No       | Louez servers (object storage); OpenAI, only for a photo the user asks to enhance, after consent                                                                                                          |
| Other user content (User content / Messages: other in-app messages)                      | What the user writes to the AI assistant                                                   | App functionality                                             | Yes    | No       | Louez servers (conversation history); the configured AI provider, after consent                                                                                                                           |
| Customer support (User content / Messages)                                               | Messages and screenshots the user sends to support                                         | App functionality (support)                                   | Yes    | No       | Gleap                                                                                                                                                                                                     |
| AI content reports (User content / Messages: other in-app messages)                      | A report of an AI answer or photo: the answer, reason, comment, e-mail                     | App functionality (safety of AI content)                      | Yes    | No       | Louez servers until the e-mail is sent; the e-mail provider (SMTP); Louez's support mailbox, or the instance's admins when self-hosted; Discord (only the store's name and the reason)                    |
| Product interaction (Usage data / App activity: app interactions)                        | Page views and named product events (ids, amounts, statuses; no renter data, no free text) | Analytics                                                     | Yes    | No       | PostHog (EU, through Louez's `/ingest` proxy)                                                                                                                                                             |
| Other diagnostic data (Diagnostics / App info and performance)                           | Device, OS and browser details sent with analytics events and support reports              | Analytics, App functionality                                  | Yes    | No       | PostHog; Gleap                                                                                                                                                                                            |
| Coarse location (Location / Approximate location)                                        | Derived from the IP address, only if the PostHog project keeps IP-based geolocation        | Analytics                                                     | Yes    | No       | PostHog                                                                                                                                                                                                   |

**What the app turns off, whatever the remote settings say** (web dashboard in a browser unchanged):

- PostHog: no session recording, autocapture, heatmaps, dead clicks, surveys, web experiments or
  performance capture; query strings and fragments are stripped from every captured URL and
  referrer. In a browser, search terms in dashboard URLs are masked.
- Gleap: no network logs, no console logs, no page tracking; a replay, if its project setting
  `enableWebReplays` is on, carries no page content (events are emptied before upload), but
  keep that setting off anyway.
- No marketing tag, affiliate tag, ad pixel, OpenReplay or client-side CRM identification loads.
- Sign-out forgets the PostHog and Gleap identities and the account's stored browser data.

**AI** (Apple guideline 5.1.2(i)). Before the first use in the app, the user is told what is sent,
to whom and why, and must agree; without it the feature stays off and the server refuses it to
the app. The consent is kept on the account, per feature and per provider, and can be given or
withdrawn later in Menu → "Données envoyées à l'IA".

- AI assistant and the storefront advisor's test: what the user writes, and the store data the
  assistant's tools read (products, reservations, figures; a customer by name in lists and in a
  reservation; contact details only when the user asks about that one customer), sent to the
  provider set by `AI_PROVIDER` (Anthropic, OpenAI or Google).
- Photo enhancement: the photo, sent to OpenAI. Background removal runs on Louez's own server.
- Reporting AI content (the flag under an answer or an AI photo): no AI provider is involved.
  The report goes to the team by e-mail, with the user's address as reply-to: the reported
  answer as the user saw it (up to 4,000 characters, which can name the store's customers) or a
  link to the photo, the reason, the user's comment (up to 1,000), the store, and the model that
  made it. The server keeps it only until the e-mail is sent (the outbox row then keeps no
  content, and is deleted after 30 days), and deleting the account deletes a report not sent
  yet. Discord gets a line with the store's name and the reason, nothing else.

**Not collected by the app**: purchases (no in-app purchase; subscriptions are not sold in the
app), financial info (Stripe hosts the payout onboarding), precise location, contacts, health,
browsing history, sensitive info.

**Before submitting**, check in the services' settings what the code cannot enforce:

- PostHog project: whether IP-based geolocation is kept (declare coarse location, or turn on
  "Discard client IP data").
- Gleap project: `enableWebReplays` off.
- fromHello: its journeys (activation e-mails) are why "Developer's marketing" is declared; drop it
  if none uses the app's events.

- **Encryption**: HTTPS only (`ITSAppUsesNonExemptEncryption = false`).
