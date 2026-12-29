import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import type { StoreSettings } from "@louez/types";

import { EmbedPeriodWidget } from "@/components/storefront/embed/embed-period-widget";
import { getStorefrontUrl } from "@/lib/storefront-url";
import { getStoreBySlug } from "@/lib/storefront/get-store-by-slug";
import { getMaxRentalMinutes, getMinRentalMinutes } from "@louez/utils";
import { getStoreReassurance } from "@/lib/utils/util.store-reassurance";

// Reuse the embed settings during a short browsing session.
export const unstable_dynamicStaleTime = 300;

interface EmbedPageProps {
  params: Promise<{ slug: string }>;
}

// The widget is framed by the store's own website; the frame must never
// surface as a page of its own in search results.
export const generateMetadata = async ({ params }: EmbedPageProps): Promise<Metadata> => {
  const { slug } = await params;
  const store = await getStoreBySlug(slug);

  return {
    title: store ? { absolute: store.name } : undefined,
    robots: { index: false, follow: false },
  };
};

const EmbedPage = async ({ params }: EmbedPageProps) => {
  const { slug } = await params;

  // Shares the request's store read with the layout; the layout already
  // answered 404 for an unknown store.
  const store = await getStoreBySlug(slug);

  if (!store) {
    notFound();
  }

  const settings: Partial<StoreSettings> = store.settings ?? {};

  return (
    // Hosts often drop the iframe in a full-width container; the widget keeps
    // its own width so the calendar never stretches across the page.
    <div className="mx-auto w-full max-w-[35rem]">
      <Suspense fallback={<div className="h-52 animate-pulse corner-xl bg-muted" />}>
        <EmbedPeriodWidget
          rentalUrl={getStorefrontUrl(slug, "/catalog")}
          pricingMode="day"
          businessHours={settings.businessHours}
          advanceNotice={settings.advanceNoticeMinutes ?? 0}
          minRentalMinutes={getMinRentalMinutes(settings)}
          maxRentalMinutes={getMaxRentalMinutes(settings)}
          timezone={settings.timezone}
          reassurance={getStoreReassurance({
            settings: store.settings,
            stripeAccountId: store.stripeAccountId,
            stripeChargesEnabled: store.stripeChargesEnabled,
            paymentProcessor: store.paymentProcessor,
            demoVertical: store.demoVertical,
          })}
        />
      </Suspense>
    </div>
  );
};

export default EmbedPage;
