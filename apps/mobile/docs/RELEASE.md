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
   migration (`native_push_tokens`). Check that
   `/.well-known/apple-app-site-association` and
   `/.well-known/assetlinks.json` answer.
5. **Reviewer account**: a demo store with products, customers and a few
   reservations (one pending request), signed in with e-mail and
   **password**: reviewers do not receive e-mail codes.
6. **Builds**: `pnpm config:check` must show `https://app.louez.io` for
   `production`; then `eas build --profile production --platform all` and
   `eas submit` (Google Play: internal track first).
7. **Website**: store badges, the `SoftwareApplication` structured data, and
   an account-deletion page or anchor (Google Play asks for its URL). Update
   any page that says Louez only runs in the browser.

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

> Louez is a management tool for rental businesses (bike, ski, tool rental shops…). The app is
> the mobile companion of our web service at louez.io: store owners manage their bookings,
> planning, customers and products, and get a notification for each new booking.
> Demo account: `<email>` / `<password>` (sign in with "Password").
> There is no purchase in the app. Louez subscriptions are not sold or advertised in the app
> (guideline 3.1.3(f)). Payments the store receives from its own customers for physical rentals
> go through Stripe Connect (guideline 3.1.5: physical goods and services used outside the
> app). Account deletion: Menu → Mon compte → Supprimer mon compte.

## Privacy (App Store labels, Google Play Data safety)

- **Contact info** (the store owner's name, e-mail, phone): account management, linked to the user.
- **User content** (inspection and product photos, signatures): app functionality, linked.
- **Identifiers** (user id, device push token): app functionality, linked.
- **Usage data and diagnostics** (PostHog product analytics, Gleap support): analytics and app
  functionality, linked, not used for tracking. Inside the app, no marketing tag, affiliate tag,
  CRM identification or session replay loads. Gleap records sessions only if its project setting
  `enableWebReplays` is on: keep it off, or declare it.
- **Financial info**: none collected by the app (Stripe hosts the payout onboarding).
- **The store's customers' data** is processed on behalf of the store: declare it as user
  content and contact info collected for app functionality.
- **Tracking**: none, so no App Tracking Transparency prompt.
- **Encryption**: HTTPS only (`ITSAppUsesNonExemptEncryption = false`).
