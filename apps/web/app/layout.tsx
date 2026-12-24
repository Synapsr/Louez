import { isLocale, defaultLocale } from "@/i18n/config";
import { cookies, headers } from "next/headers";
import { DEMO_LOCALE_HEADER, DEMO_ROUTE_HEADER } from "@/lib/landing-demos/policy";
import { isDemoRequest } from "@/lib/demo/demo-request";
import type { Metadata, Viewport } from "next";
import dynamic from "next/dynamic";
import { connection } from "next/server";
import { getLocale, getTranslations } from "next-intl/server";

import { NuqsAdapter } from "nuqs/adapters/next/app";

import { AnchoredToastProvider, ToastProvider } from "@louez/ui";

import { EvlogProvider } from "@/components/evlog-provider";
import { InstanceProvider } from "@/components/instance-provider";
import { MarketingTrackers } from "@/components/marketing-trackers";
import { NativeAppProvider } from "@/components/native/native-app-provider";
import { NativeShellBridge } from "@/components/native/native-shell-bridge";
import { PostHogBootstrap } from "@/components/shared/posthog-bootstrap";
import { PostHogClientProvider } from "@/components/shared/posthog-client-provider";
import { PublicEnvProvider } from "@/components/shared/public-env-provider";

import { getPublicEnv } from "@/env";
import { getInstanceConfig } from "@/lib/deployment";
import { loadsClientAnalytics } from "@/lib/handoffs/handoff-privacy";
import { getRootTitleMetadata } from "@/lib/instance-branding";
import { getNativeAppContext } from "@/lib/native/app-context.server";
import { ORPCProvider } from "@/lib/orpc/provider";
import { NO_INDEX_ROBOTS, isSearchIndexingEnabled } from "@/lib/search-indexing";
import { clientTrackingFor } from "@/lib/util.client-tracking";

// Import translations directly since this is a root layout without NextIntlProvider
import messages from "@/messages/fr.json";

import "./globals.css";

// Development only: `?statuts=<id>` swaps the reservation status palette app-wide
// (components/dev/status-palette-switcher.tsx). The condition is folded at build time, so
// neither the component nor its stylesheet reaches a production bundle.
const StatusPaletteSwitcher =
  process.env.NODE_ENV === "development"
    ? dynamic(() =>
        import("@/components/dev/status-palette-switcher").then(
          (loaded) => loaded.StatusPaletteSwitcher,
        ),
      )
    : null;

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

// The title is set per request (generateMetadata), from LOUEZ_INSTANCE_NAME.
const baseMetadata: Metadata = {
  description: messages.app.description,
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
      { url: "/favicon-16x16.png", sizes: "16x16", type: "image/png" },
    ],
    apple: "/apple-touch-icon.png",
    shortcut: "/favicon.svg",
  },
};

// The Louez app (lib/native): edge to edge under its status bar and floating tab
// bar, no pinch zoom, and the keyboard resizes the page so fields stay in view.
const NATIVE_APP_VIEWPORT: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
};

export async function generateViewport(): Promise<Viewport> {
  const nativeApp = await getNativeAppContext();
  return nativeApp.isNativeApp ? NATIVE_APP_VIEWPORT : {};
}

// Read at request time, so the prebuilt image honors LOUEZ_INSTANCE_NAME and
// LOUEZ_SEARCH_INDEXING. A page that sets its own robots (lib/seo.tsx) applies the
// switch itself. The title never names a store: pages before a store is chosen
// (sign-in, store choice, onboarding) only carry this one.
export async function generateMetadata(): Promise<Metadata> {
  await connection();
  const metadata: Metadata = { ...baseMetadata, title: getRootTitleMetadata(messages.app.name) };
  if (isSearchIndexingEnabled()) return metadata;
  return { ...metadata, robots: NO_INDEX_ROBOTS };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Instance capabilities are injected into the prebuilt Docker image at
  // runtime. Without this request boundary, Cache Components can freeze the
  // build host's default LOUEZ_MODE into the static shell and hydrate the
  // client with the wrong deployment mode.
  await connection();
  const requestHeaders = await headers();
  const isPublicDemo = requestHeaders.get(DEMO_ROUTE_HEADER) === "1";
  const browserDemo = requestHeaders.get(DEMO_ROUTE_HEADER) === "browser";
  const inDemoStore =
    browserDemo || (await isDemoRequest({ headers: requestHeaders, cookies: await cookies() }));
  const nativeApp = await getNativeAppContext();
  const tracking = clientTrackingFor({
    headers: requestHeaders,
    isPublicDemo,
    inDemoStore,
    isNativeApp: nativeApp.isNativeApp,
  });
  const instanceConfig = getInstanceConfig();
  const publicEnv = getPublicEnv();
  // Drives the document language for screen readers and translation tools.
  const demoLocale = requestHeaders.get(DEMO_LOCALE_HEADER);
  const locale = isPublicDemo
    ? isLocale(demoLocale)
      ? demoLocale
      : defaultLocale
    : await getLocale();

  // Inside the Louez app: the page's side of the bridge, and who is signed in for it.
  // Loaded only there, so a browser request never pulls the session lookup in. Never
  // on a store's own host (the proxy names the store in `x-store-slug`): a storefront
  // is no page of the app, and the bridge itself keeps to the app's pages.
  let nativeShell: React.ReactNode = null;
  if (nativeApp.isNativeApp && !requestHeaders.has("x-store-slug")) {
    const { getNativeSessionSummary } = await import("@/lib/native/session-summary.server");
    const t = await getTranslations("nativeApp");
    nativeShell = (
      <NativeShellBridge
        session={await getNativeSessionSummary()}
        labels={{ fileFailed: t("fileFailed") }}
      />
    );
  }

  const app = (
    <ORPCProvider>
      <ToastProvider position="top-center">
        <AnchoredToastProvider>
          {children}
          {nativeShell}
        </AnchoredToastProvider>
      </ToastProvider>
    </ORPCProvider>
  );
  const page = isPublicDemo ? (
    children
  ) : (
    <>
      {tracking.productAnalytics && <PostHogBootstrap />}
      <InstanceProvider config={instanceConfig}>
        <NuqsAdapter>
          {tracking.productAnalytics ? <EvlogProvider>{app}</EvlogProvider> : app}
        </NuqsAdapter>
      </InstanceProvider>
    </>
  );

  return (
    <>
      {/* {process.env.NODE_ENV === 'development' && <Agentation />} */}

      <html
        lang={locale}
        suppressHydrationWarning
        className="overscroll-none"
        data-native-app={nativeApp.platform ?? undefined}
      >
        {tracking.marketingTrackers && <MarketingTrackers />}

        <head>
          <link
            rel="preload"
            href="/fonts/Inter-4.1/web/InterVariable.woff2"
            as="font"
            type="font/woff2"
            crossOrigin="anonymous"
          />
        </head>
        <body className="font-body antialiased">
          <NativeAppProvider value={nativeApp}>
            <PublicEnvProvider config={publicEnv}>
              {loadsClientAnalytics(requestHeaders) ? (
                <PostHogClientProvider>{page}</PostHogClientProvider>
              ) : (
                page
              )}
            </PublicEnvProvider>
          </NativeAppProvider>
          {StatusPaletteSwitcher && <StatusPaletteSwitcher />}
        </body>
      </html>
    </>
  );
}
