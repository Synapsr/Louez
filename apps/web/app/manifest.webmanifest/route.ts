import { NextResponse } from "next/server";

import { getLocale, getTranslations } from "next-intl/server";

import { getAppName } from "@/lib/instance-branding";

// Localized per request so the installed app's metadata (description, lang)
// matches each visitor's language rather than a single fixed locale. The locale
// is resolved by the shared next-intl config (NEXT_LOCALE cookie, then
// Accept-Language) — see apps/web/i18n/request.ts.
// White for the install splash and standalone chrome, the icon's own tile, so
// the warm-ink mark sits on the same white at launch (the live in-app
// theme-color is handled responsively by the dashboard layout's viewport).
const BRAND_COLOR = "#ffffff";

// Bumped whenever the mark changes. An installed PWA snapshots its icon at
// install time and will not re-fetch an unchanged URL, so without this the new
// symbol only reaches fresh installs.
const ICON_VERSION = "3";

// Named after the instance (LOUEZ_INSTANCE_NAME), never after a store: the manifest
// is the same for every visitor and reads no session.
export async function GET() {
  const appName = getAppName();
  const locale = await getLocale();
  const t = await getTranslations({
    locale,
    namespace: "dashboard.installPrompt",
  });

  const manifest = {
    name: appName,
    short_name: appName,
    description: t("subtitle"),
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: BRAND_COLOR,
    theme_color: BRAND_COLOR,
    lang: locale,
    dir: "ltr",
    categories: ["business", "productivity"],
    icons: [
      {
        src: `/icons/icon-192.png?v=${ICON_VERSION}`,
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: `/icons/icon-512.png?v=${ICON_VERSION}`,
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: `/icons/maskable-192.png?v=${ICON_VERSION}`,
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: `/icons/maskable-512.png?v=${ICON_VERSION}`,
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };

  return new NextResponse(JSON.stringify(manifest), {
    headers: {
      "Content-Type": "application/manifest+json",
      "Cache-Control": "private, max-age=0, must-revalidate",
    },
  });
}
