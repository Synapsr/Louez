import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { getLocale, getTranslations } from "next-intl/server";

import { countAiCrawl } from "@/lib/ai-visibility/count-ai-crawl";
import { generateStoreMetadata, stripHtml } from "@/lib/seo";
import { getStoreBySlug } from "@/lib/storefront/get-store-by-slug";
import { STORE_THEME_VIEWPORT_COLORS } from "@/lib/theme/util.store-theme";

import { StorefrontLayoutContent } from "./storefront-layout-content";

interface StorefrontLayoutParams {
  params: Promise<{ slug: string }>;
}

export const generateMetadata = async ({ params }: StorefrontLayoutParams): Promise<Metadata> => {
  const { slug } = await params;
  const [store, t, locale] = await Promise.all([
    getStoreBySlug(slug),
    getTranslations("storefront.meta"),
    getLocale(),
  ]);

  if (!store) {
    return { title: t("storeNotFound") };
  }

  const googleSiteVerification = store.settings?.seo?.googleSiteVerification;

  return {
    ...generateStoreMetadata(
      {
        id: store.id,
        demoVertical: store.demoVertical,
        allowSearchIndexing: store.allowSearchIndexing,
        name: store.name,
        slug: store.slug,
        description: store.description,
        email: store.email,
        phone: store.phone,
        address: store.address,
        latitude: store.latitude,
        longitude: store.longitude,
        logoUrl: store.logoUrl,
        tagline: store.tagline,
        faviconUrl: store.faviconUrl,
        settings: store.settings,
        theme: store.theme,
      },
      {
        description:
          stripHtml(store.tagline || "") ||
          (store.description
            ? stripHtml(store.description)
            : t("description", { store: store.name })),
        locale,
      },
    ),
    // Search Console ownership proof; pages never override this key, so it
    // reaches every storefront page from here.
    ...(googleSiteVerification && { verification: { google: googleSiteVerification } }),
  };
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

// Store existence, metadata, theme, and embed mode are resolved per request.
export const instant = false;

const StorefrontLayout = async ({
  children,
  params,
}: StorefrontLayoutParams & {
  children: React.ReactNode;
}) => {
  const { slug } = await params;

  // An unknown or not-yet-onboarded store answers a real 404 here, before
  // the Suspense boundary, so the response status is not a 200 shell. The
  // read is React-cached and shared with the metadata and the content.
  const store = await getStoreBySlug(slug);

  if (!store) {
    notFound();
  }

  // Legacy id → slug redirects belong in the leaf pages (`product/[productId]`
  // and `catalog`), never in this shared layout: under Cache Components PPR,
  // throwing `permanentRedirect` from a shared `[slug]` layout streams a
  // client `router.replace` while keeping the errored layout segment mounted,
  // which loops (`Throttling navigation`) and leaves the page blank.
  const headerStore = await headers();

  // An AI crawler's read counts for « Être trouvé par les IA », after the response;
  // a store hidden from search engines asks crawlers to stay away, so none counts.
  if (store.allowSearchIndexing) {
    countAiCrawl({ storeId: store.id, userAgent: headerStore.get("user-agent"), resource: "page" });
  }

  return (
    <>
      {/* React hoists this store-specific colour into the document head. */}
      <meta
        name="theme-color"
        content={STORE_THEME_VIEWPORT_COLORS[store.theme?.mode === "dark" ? "dark" : "light"]}
      />
      <Suspense fallback={<div className="min-h-dvh bg-background" />}>
        <StorefrontLayoutContent params={params}>{children}</StorefrontLayoutContent>
      </Suspense>
    </>
  );
};

export default StorefrontLayout;
