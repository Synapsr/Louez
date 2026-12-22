# Louez for iOS and Android

The Louez app shows the dashboard (`https://app.louez.io`) in WebViews and
adds what only a phone can do: native tabs, back gestures, haptics, push
notifications, the share sheet, files and printing. Pages are not rewritten:
every screen is a dashboard page, and shipping the web ships the app's
content.

It is a standalone Expo package (Expo SDK 58, React Native 0.88, Expo
Router, `react-native-webview` 14). It is not part of the web pnpm workspace:
it has its own `pnpm-lock.yaml` and a hoisted `node_modules`.

## Getting started

```sh
cd apps/mobile
pnpm install          # also generates src/components/tab-icons.generated.ts
pnpm test             # protocol + strings in sync, then the unit tests
pnpm typecheck && pnpm lint && pnpm format:check
```

`pnpm install` writes the four tab icons (the dashboard's own, from the
licensed `nucleo-ui-outline-18` package, which cannot be redistributed in
this repository) into a gitignored file. EAS build servers do the same at
install.

EAS installs from the repository's root, whose workspace leaves this package
out: the `eas-build-pre-install` script installs it from its own lockfile
first, so the build reads its app config with Expo in place.

### Run on a device or emulator

The app needs a development build (a dev client): Expo Go cannot load its
native modules or the WebView patch.

| Against                  | Command                                                                    |
| ------------------------ | -------------------------------------------------------------------------- |
| Local `next dev` (:3000) | `EXPO_PUBLIC_LOUEZ_URL=http://localhost:3000 pnpm android` (or `pnpm ios`) |
| Preprod                  | `EXPO_PUBLIC_LOUEZ_URL=https://app.louez.app pnpm android`                 |
| Production               | `pnpm android` (the default backend is `https://app.louez.io`)             |

- Android emulator or USB phone against localhost: run
  `adb reverse tcp:3000 tcp:3000` so `localhost:3000` on the phone reaches
  your machine.
- iOS simulator: `localhost` is the Mac itself. A physical iPhone cannot
  reach your machine's localhost; use preprod.
- `EXPO_PUBLIC_LOUEZ_URL` is an origin (no path). It must be https, except
  `http://localhost` / `http://127.0.0.1` in local and development builds.
  Preview and store builds refuse plain http at config time.
- `LOUEZ_WEBVIEW_DEBUG=1` makes the WebViews inspectable from
  `chrome://inspect` (Android) or Safari's Develop menu (iOS) in a release
  build; development builds always are. Never in production builds.
- After changing `app.config.ts`, a plugin or a native dependency, rebuild
  the native project (`npx expo prebuild --clean`, then run again). `ios/`
  and `android/` are generated and gitignored.

A standalone Android APK with the JavaScript bundled, signed with the debug
key, for a quick check without Metro:

```sh
EXPO_PUBLIC_LOUEZ_URL=https://app.louez.io npx expo prebuild --platform android --clean
cd android && ./gradlew assembleRelease
adb install -r app/build/outputs/apk/release/app-release.apk
```

## Builds and releases (EAS)

`eas.json` has four profiles, plus `development-simulator` (the same dev
client for the iOS simulator). `pnpm config:check` prints what each one
resolves to (backend, local http, APNs environment), and fails when one
shows another dashboard than its kind of build, lets the WebViews be
inspected in production, signs a preview or store build for development
APNs, or lacks the associated domains or the verified Android link filter
(`scripts/release-checks.ts`). A missing `EAS_PROJECT_ID` is a warning
locally and an error on EAS (`EAS_BUILD`). Every profile but the
development ones is a release build: https only, and production APNs
whatever `APS_ENVIRONMENT` says.

| Profile       | Use                                                   | Backend                 |
| ------------- | ----------------------------------------------------- | ----------------------- |
| `development` | dev client, internal distribution                     | `http://localhost:3000` |
| `preview`     | internal builds for testers (APK, ad hoc)             | `https://app.louez.app` |
| `testflight`  | preview signed for TestFlight and Play internal tests | `https://app.louez.app` |
| `production`  | App Store and Google Play, build number bumped by EAS | `https://app.louez.io`  |

```sh
eas build --profile preview --platform android
eas build --profile testflight --platform ios --auto-submit
eas build --profile production --platform all
eas submit --profile production --platform ios
```

The first store release (accounts, server settings, store listings, review
notes, privacy labels) is described in [docs/RELEASE.md](docs/RELEASE.md).

Before the first build, someone with the Expo, Apple and Google accounts
must:

- link the project (`eas init`) and set `EAS_PROJECT_ID` as an EAS
  environment variable (push tokens need it);
- add the Firebase config for Android push as the `GOOGLE_SERVICES_JSON`
  file variable (or drop `google-services.json` here locally; it is
  gitignored);
- let EAS create the iOS push key and the Android upload key;
- publish `apple-app-site-association` and `assetlinks.json` on the
  dashboard's domain (see "What the web provides").

The app version is `version` in `app.config.ts`; build numbers come from
EAS (`appVersionSource: remote`). Raise the version for every store release
whose native side changed.

## Architecture

```
src/
  app/                  Expo Router routes
    _layout.tsx         splash, notifications, stack (tabs, Create sheet, full-screen page)
    (tabs)/_layout.tsx  signed-out screen, or the four tab WebViews and the tab bar
    create.tsx          the Create sheet (native form sheet)
    page.tsx            full-screen page with a native close button
    +native-intent.ts   universal links and notification URLs
  bridge/               web ↔ app messages
    protocol.ts         copy of apps/web/lib/native/protocol.ts (do not edit)
    injected.ts         window.LouezNative, data-native-app, inset CSS vars, link interception
    envelope.ts         per-WebView nonce around every message
    validate.ts         strict validation of requests and signals
    handlers.ts         one handler per request
    transfers.ts, files.ts   chunked file transfers, preview, share and print
  components/           tab bar, Create sheet, WebView screen, error and offline views
  hooks/                one concern each (bridge, navigation policy, insets, back, keyboard…)
  i18n/                 the 13 dashboard locales (strings reused from apps/web/messages)
  navigation.ts         where a URL may load: here, another tab, full screen, a browser…
  shell-state.ts        pure state of the shell (mode, tabs, signals); shell-store.ts holds it
  shell-actions.ts      what the shell does: open a tab, sign out, apply a signal…
```

- **Screens.** Signed out, a single WebView shows `/login` (and `/signup`,
  `/change-password`) without the tab bar. Signed in, each tab
  (`NATIVE_TAB_ROOTS`) is its own WebView with its own history. A tab mounts
  when it is first shown; once the first page has loaded (with no error
  after it), the others warm one after another, and visited tabs stay
  mounted. A failed page pauses the warmup until a page loads again.
  Full-screen paths (onboarding, store editor…) open in a modal WebView with
  a native close button; another one asked for meanwhile replaces it there.
  Closing reloads the tab it came from, or starts that tab over at its root
  when its own load opened the page (a `?store=` link, a store not set up
  yet). There is no close button (and Android's Back leaves the app) on the
  first setup before any tab showed the dashboard, nor on a page that the
  tab just closed onto sent straight back: closing would only loop.
- **State.** `shell-state.ts` is a pure reducer (tested). `shell-store.ts`
  holds it and React reads it with `useSyncExternalStore`. The store decides
  which tab shows; `(tabs)/_layout.tsx` stacks the four tab WebViews and
  shows that one (the others stay mounted, transparent, out of touch and
  of screen readers).
- **Navigation decisions.** Every navigation a WebView asks about (a link,
  a redirect, a script) goes through `decideNavigation` (`navigation.ts`):
  load in place, open another tab's root, open full screen, leave the
  signed-in mode, download through the page, block a purchase page, open
  another site in the in-app browser, or hand `tel:`/`mailto:`/maps to the
  system. `about:blank` popups are ignored.
  As in a native app, a page tapped in a tab is pushed on that tab, even a
  page of another tab (a customer's reservation, opened in Customers): Back
  (the iOS swipe, Android's Back, the page's own arrow) returns to the page
  it came from, and the tab bar keeps the tab. Only another tab's root page
  (its list, Home, the calendar view of Reservations) shows that tab. A
  notification, a link that opens the app, and the Create sheet's new
  reservation or customer open in their owner tab.
  A page's back arrow (`NATIVE_BACK_LINK_ATTRIBUTE`) steps back in the
  tab's history when there is a page before, rather than loading its
  parent page.
  The dashboard's own router changes pages without asking: the injected
  script turns a tap on a link the app handles into a full navigation, and
  any page a WebView shows without a load (a `router.push`, a redirect the
  system followed) gets the same decision once shown, after which the
  WebView goes back, or to its tab's root (`decideReachedPage`).
  Only the WebView on screen acts beyond its page (`guardDecision`): one
  behind it (a warming tab, the tab under the full-screen page) only loads
  its pages or ends the session, and a tab whose first page is refused that
  way starts over at its root once shown. Another site or a system app also
  needs a touch on the WebView in the last 10 seconds.
  A new window (`window.open`, `target=_blank`) needs a tap the app saw: it
  opens another https site in the in-app browser, hands mail and messages to
  the system, loads a page of the app in place, and never signs out,
  downloads or switches tabs (`decideNewWindow`).
  The patch in `patches/` (`pnpm test:native` runs its Java tests): on
  Android a timed-out decision blocks the load (upstream let it through), a
  page gets a window only from a tap and that hidden window is destroyed
  after its first navigation, the bridge script runs at the start of each
  document; on both platforms only the main frame's messages reach the app.
- **Sign-in and sign-out.** Reaching a signed-out path from a tab, or a
  `page` signal with `signedIn: false` from the screen on top, closes the
  tabs. A tab behind it closes them only from a signed-out page, or when the
  screen on top agrees: a page that could not read the session never closes
  the one in use. Signing out also clears the app badge and the delivered
  notifications, the WebViews' HTTP cache (and on iOS the pages' storage)
  and the files in transit. Reaching a dashboard page from the signed-out
  screen opens them. A different user or store in a `page` signal reloads
  the other tabs.
- **Platform behaviour.** iOS back swipe in each WebView. Android back:
  close the page's overlay, then go back in the page, then the tab's root,
  then the home tab, then leave the app. Pull to refresh (on Android only
  while the page reports its top shown, `scroll` signal, with a tick once
  the pull went far enough). Tabs switch at once on iOS; on Android the new
  tab fades in, unless Reduce Motion is on. Pages slide in and out within a
  tab by the dashboard's own view transitions
  (`apps/web/components/native/native-page-motion.tsx`). The tab bar hides
  while the keyboard is open; on Android the page then ends above the
  keyboard and scrolls its field into view (the window never pans for a
  WebView). Offline banner, error view with retry (a network error or a
  server error of the page), recovery when the WebView's renderer dies. Back
  in the foreground, the app tells every page how long it was away
  (`app.foreground`); the page refreshes its data after more than a minute,
  the WebView itself is not reloaded. The status bar follows the page's
  theme.
- **Push.** A notification's `data.url` (a dashboard path) opens in its
  owner tab, also from a cold start. The app opens on the tabs before it
  knows the session (`session: "starting"`): when the sign-in page comes
  first, the page (or a link's) opens once signed in. `push.received` tells
  the open pages.
  The Reservations tab counts the store shown (`badge`); the app icon counts
  every store of the account (`appBadge`), as a push does.
- **Strings.** The few native strings follow the dashboard's language
  (`page.locale`), and the device language before the first page.

## How the web and the app talk

`apps/web/lib/native/protocol.ts` is the contract and the single source of
truth. `src/bridge/protocol.ts` is a byte-for-byte copy:

```sh
pnpm protocol:sync    # copy after the web file changed
pnpm protocol:check   # fails when the copy drifts (also part of pnpm test)
```

- The app adds `LouezApp/<version> (<platform>; protocol <n>)` to the
  User-Agent, so the server knows it is in the app (and sets a marker
  cookie).
- Before the page's scripts run, the app injects `window.LouezNative`, sets
  `<html data-native-app="ios|android">` and two CSS variables in CSS pixels:
  `--louez-native-top-inset` (status bar) and `--louez-native-bottom-inset`
  (home indicator, plus the tab bar while it shows).
- **Requests** (web → app, answered): `haptics`, `share`, `browser.open`,
  `browser.authSession`, `push.getStatus`, `push.requestPermission`,
  `app.openSettings`, `file.chunk.start` / `append` / `abort`, `file.open`,
  `print`. The app answers `accepted` at once, then `response` with the
  result or an error code; a request that shows something over the app
  waits until `accepted` reached the page (Android sends nothing to the
  WebView while another screen covers the app). Sharing, opening a browser
  or a file, printing, asking for push permission and opening the settings
  need a real tap: in the page in the last minute (checked by the injected
  script), and a touch on the WebView the app saw itself in the last 10
  seconds (a file handed over may take 2 minutes when its transfer started
  right after the touch).
  One sheet, dialog or browser shows at a time; haptics are throttled.
  A request belongs to its document: once the WebView starts another page
  or a new WebView mounts, its pending steps and its answer are dropped and
  the touches seen before no longer count.
- **Shell signals** (web → app, never answered): `page` (path, title,
  signed in, user, store, store URL, theme, locale, background), `chrome`
  (hide the tab bar), `overlay` (a dialog or sheet is open), `scroll`
  (at top), `badge` (pending reservations).
- **Events** (app → web, a `louez:native` DOM event): `tab.reselected`,
  `overlay.close`, `file.download`, `push.received`, `app.foreground`.
- Only the main frame of the configured backend origin, on a page of the
  app (`isNativeAppPagePath`), can talk to the app. Every message carries a
  nonce, new for each mount of the WebView. Anything that does not validate
  exactly is rejected.
- Sign-out must call `clearAllTransfers()` (`bridge/handlers.ts`): it drops
  the files the page handed over and deletes them from the cache.

### Compatibility rules

Phones keep old versions of the app for months, and the web ships every
day:

1. Never change the shape or meaning of an existing message, path list or
   constant. Add a new one instead.
2. A new request or event bumps `LOUEZ_NATIVE_PROTOCOL_VERSION` and is
   listed in `NATIVE_REQUEST_SINCE`. The web reads the protocol version from
   the User-Agent and only uses what that app version knows.
3. Change the web file first, then `pnpm protocol:sync` here, in the same
   pull request when both sides change.
4. The app must keep working with a dashboard that sends no signal at all
   (an older web, a page that crashed): it then falls back to URL-based
   decisions.

## Native or web?

The default is web: a change to a page belongs in `apps/web`, and reaches
every app version at once. Native code is for what a page cannot do well:

- the tab bar, the Create sheet, the back gestures and the Android back
  button;
- haptics, push notifications and the app badge;
- the share sheet, file preview and printing;
- the in-app browser and system browser sessions (Stripe onboarding);
- the signed-out and full-screen modes, the offline and error views.

Anything native must ship through the stores and review, so keep it small
and generic, and give the web a way to drive it (a request, a signal or a
path list in the protocol).

## What the web provides

- `/.well-known/apple-app-site-association` (app id `<team id>.io.louez.app`,
  `webcredentials`, and `applinks` for each page of `NATIVE_LINK_PATHS` and
  its sub-pages: the dashboard and the account deletion confirmation the
  e-mail links to) and `/.well-known/assetlinks.json` (package
  `io.louez.app`, the Play signing certificate) on `app.louez.io`. The app
  declares the same paths for Android (`appLinkData` in `app.config.ts`).
- `/api/native/return?to=<path>`, redirecting to
  `louez://native-return?to=<path>` after a system browser session, for a
  page of `NATIVE_RETURN_ROOTS` (the dashboard, the onboarding).
- The shell signals above, the inset CSS variables on sticky and fixed
  elements, and hiding purchase entries in the app.
- Push sending: notifications carry `data.url` with a dashboard path, and
  on iOS the recipient's pending requests over all their stores as the icon
  badge, so it is right while the app is closed. In production, Expo's
  enhanced push security is on for the project and the server sends with
  its access token (`EXPO_ACCESS_TOKEN`); without it the server still
  sends, and logs a warning once the app is in use.
