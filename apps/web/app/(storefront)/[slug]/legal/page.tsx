import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { getLocale, getTranslations } from "next-intl/server";

import {
  DescriptionDetails,
  DescriptionItem,
  DescriptionList,
  DescriptionTerm,
} from "@louez/ui/components/description-list";

import { LegalPageShell } from "@/components/storefront/shell/legal-page-shell";
import { LegalSection } from "@/components/storefront/shell/legal-section";
import { RichText } from "@/components/storefront/ui/rich-text";
import { getHostedBy } from "@/lib/hosting";
import { generateStoreMetadata } from "@/lib/seo";
import { getStoreBySlug } from "@/lib/storefront/get-store-by-slug";
import { hasRichTextContent } from "@louez/utils";

interface LegalNoticePageProps {
  params: Promise<{ slug: string }>;
}

export const unstable_dynamicStaleTime = 300;

export const generateMetadata = async ({ params }: LegalNoticePageProps): Promise<Metadata> => {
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
      title: `${t("legalNotice.title")} - ${store.name}`,
      description: t("legalNotice.metaDescription", { name: store.name }),
      path: "/legal",
      locale,
    },
  );
};

const LegalNoticePage = async ({ params }: LegalNoticePageProps) => {
  const { slug } = await params;
  const [store, t] = await Promise.all([getStoreBySlug(slug), getTranslations("storefront.legal")]);

  if (!store) {
    notFound();
  }

  // The hosting line names LumyCloud, so it only holds on Louez Cloud; any other
  // instance is hosted by whoever runs it.
  const showHosting = getHostedBy() === "lumycloud";
  const contactLink = store.email ? (
    <a
      href={`mailto:${store.email}`}
      className="font-medium text-foreground underline underline-offset-4"
    >
      {store.email}
    </a>
  ) : (
    t("personalData.siteManager")
  );

  return (
    <LegalPageShell title={t("legalNotice.title")}>
      <LegalSection title={t("legalNotice.editorInfo")}>
        {hasRichTextContent(store.legalNotice) ? (
          <RichText html={store.legalNotice} />
        ) : (
          <DescriptionList layout="stacked">
            <DescriptionItem>
              <DescriptionTerm>{t("legalNotice.companyName")}</DescriptionTerm>
              <DescriptionDetails>{store.name}</DescriptionDetails>
            </DescriptionItem>
            {store.address ? (
              <DescriptionItem>
                <DescriptionTerm>{t("legalNotice.headquarters")}</DescriptionTerm>
                <DescriptionDetails className="whitespace-pre-line">
                  {store.address}
                </DescriptionDetails>
              </DescriptionItem>
            ) : null}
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
          </DescriptionList>
        )}
      </LegalSection>

      {showHosting ? (
        <LegalSection title={t("hosting.title")}>
          <p>{t("hosting.description")}</p>
        </LegalSection>
      ) : null}

      <LegalSection title={t("intellectualProperty.title")}>
        <p>{t("intellectualProperty.content1", { name: store.name })}</p>
        <p>{t("intellectualProperty.content2", { name: store.name })}</p>
      </LegalSection>

      <LegalSection title={t("personalData.title")}>
        <p>{t("personalData.content1", { name: store.name })}</p>
        <p>
          {t("personalData.content2")} {contactLink}.
        </p>
      </LegalSection>
    </LegalPageShell>
  );
};

export default LegalNoticePage;
