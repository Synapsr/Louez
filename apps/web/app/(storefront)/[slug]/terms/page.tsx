import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { FileTextIcon } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";

import { Button } from "@louez/ui";
import {
  DescriptionDetails,
  DescriptionItem,
  DescriptionList,
  DescriptionTerm,
} from "@louez/ui/components/description-list";

import { LegalPageShell } from "@/components/storefront/shell/legal-page-shell";
import { LegalSection } from "@/components/storefront/shell/legal-section";
import { EmptyState } from "@/components/storefront/ui/empty-state";
import { RichText } from "@/components/storefront/ui/rich-text";
import { generateStoreMetadata } from "@/lib/seo";
import { getStoreBySlug } from "@/lib/storefront/get-store-by-slug";
import { hasRichTextContent } from "@louez/utils";

interface TermsPageProps {
  params: Promise<{ slug: string }>;
}

export const unstable_dynamicStaleTime = 300;

export const generateMetadata = async ({ params }: TermsPageProps): Promise<Metadata> => {
  const { slug } = await params;
  const [store, t, locale] = await Promise.all([
    getStoreBySlug(slug),
    getTranslations("storefront.legal"),
    getLocale(),
  ]);

  if (!store) {
    return {};
  }

  return generateStoreMetadata(
    {
      id: store.id,
      demoVertical: store.demoVertical,
      allowSearchIndexing: store.allowSearchIndexing,
      name: store.name,
      slug: store.slug,
      tagline: store.tagline,
      faviconUrl: store.faviconUrl,
      settings: store.settings,
      theme: store.theme,
    },
    {
      title: `${t("cgv.title")} - ${store.name}`,
      description: t("cgv.metaDescription", { name: store.name }),
      path: "/terms",
      locale,
      // Without written terms the page is a placeholder: thin content that
      // would only dilute the store's crawl budget.
      noIndex: !hasRichTextContent(store.cgv),
    },
  );
};

const TermsPage = async ({ params }: TermsPageProps) => {
  const { slug } = await params;
  const [store, t] = await Promise.all([getStoreBySlug(slug), getTranslations("storefront.legal")]);

  if (!store) {
    notFound();
  }

  const hasContact = Boolean(store.email || store.phone || store.address);

  return (
    <LegalPageShell title={t("cgv.title")}>
      {hasRichTextContent(store.cgv) ? (
        <RichText html={store.cgv} />
      ) : (
        <EmptyState
          tone="card"
          icon={<FileTextIcon />}
          title={t("cgv.noCgv")}
          description={t("cgv.contactSeller")}
          action={
            store.email ? (
              <Button variant="outline" render={<a href={`mailto:${store.email}`} />}>
                {t("contact")}
              </Button>
            ) : undefined
          }
        />
      )}

      {hasContact ? (
        <LegalSection title={t("contact")}>
          <DescriptionList layout="stacked">
            {store.email ? (
              <DescriptionItem>
                <DescriptionTerm>{t("legalNotice.email")}</DescriptionTerm>
                <DescriptionDetails>
                  <a href={`mailto:${store.email}`} className="underline underline-offset-4">
                    {store.email}
                  </a>
                </DescriptionDetails>
              </DescriptionItem>
            ) : null}
            {store.phone ? (
              <DescriptionItem>
                <DescriptionTerm>{t("legalNotice.phone")}</DescriptionTerm>
                <DescriptionDetails>
                  <a href={`tel:${store.phone}`} className="underline underline-offset-4">
                    {store.phone}
                  </a>
                </DescriptionDetails>
              </DescriptionItem>
            ) : null}
            {store.address ? (
              <DescriptionItem>
                <DescriptionTerm>{t("legalNotice.address")}</DescriptionTerm>
                <DescriptionDetails className="whitespace-pre-line">
                  {store.address}
                </DescriptionDetails>
              </DescriptionItem>
            ) : null}
          </DescriptionList>
        </LegalSection>
      ) : null}
    </LegalPageShell>
  );
};

export default TermsPage;
