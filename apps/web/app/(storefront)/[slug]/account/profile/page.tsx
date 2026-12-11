import { getCustomerAccountFields } from "@louez/api/services/customer-profile-fields";

import { CustomerCommunicationsForm } from "@/components/storefront/account/customer-communications-form";
import { getCustomerReminderPreferences } from "@/lib/notifications/customer-reminder-preferences";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { CustomerProfileForm } from "@/components/storefront/account/customer-profile-form";
import { SectionHeader } from "@/components/storefront/ui/section-header";
import { StorefrontSection } from "@/components/storefront/ui/storefront-section";
import { requireCustomerSession } from "@/lib/customer-auth/require-customer-session";
import { getStoreBySlug } from "@/lib/storefront/get-store-by-slug";
import { toCheckoutInitialCustomer } from "@/app/(storefront)/[slug]/checkout/util.checkout-customer";

import { CustomerExtraFieldsSection } from "./customer-extra-fields-section";

export const generateMetadata = async (): Promise<Metadata> => {
  const t = await getTranslations("storefront.account.profile");
  return { title: t("title"), robots: { index: false, follow: false } };
};

const CustomerProfilePage = async ({ params }: { params: Promise<{ slug: string }> }) => {
  const { slug } = await params;
  const store = await getStoreBySlug(slug);
  if (!store) notFound();
  const session = await requireCustomerSession(store, "/account/profile");
  // What `storefront.customerFields.myValues` answers, read here for the first paint.
  const [preferences, extraFields] = await Promise.all([
    getCustomerReminderPreferences(store.id, session.customerId),
    getCustomerAccountFields({
      storeId: store.id,
      customerId: session.customerId,
      settings: store.settings,
    }),
  ]);
  const t = await getTranslations("storefront.account.profile");
  return (
    <StorefrontSection contentClassName="flex max-w-2xl flex-col gap-6 sm:gap-8">
      <SectionHeader
        level="h1"
        title={t("title")}
        description={t("description")}
        className="mb-zero sm:mb-zero"
      />
      <CustomerProfileForm
        initialCustomer={toCheckoutInitialCustomer(session.customer)}
        storeSlug={slug}
        country={store.settings?.country ?? "FR"}
      />
      {extraFields && <CustomerExtraFieldsSection initialData={extraFields} />}
      <CustomerCommunicationsForm storeSlug={slug} preferences={preferences} />
    </StorefrontSection>
  );
};

export default CustomerProfilePage;
