import { useTranslations } from "next-intl";

import { RichTextHtml } from "@/components/storefront/ui/rich-text-html";
import { SectionHeader } from "@/components/storefront/ui/section-header";

import { hasRichTextContent } from "@louez/utils";

interface ProductDescriptionProps {
  /** The description's editor HTML, sanitised on the server (the product page does it). */
  html: string | null;
  className?: string;
}

/** The product's editor text, rendered once for every screen size. */
export const ProductDescription = ({ html, className }: ProductDescriptionProps) => {
  const t = useTranslations("storefront.product");

  if (!hasRichTextContent(html)) {
    return null;
  }

  return (
    <section aria-labelledby="product-description" className={className}>
      <SectionHeader
        id="product-description"
        level="h2"
        title={t("description")}
        className="mb-l"
      />
      <RichTextHtml
        safeHtml={html}
        size="base"
        className="leading-relaxed sm:leading-relaxed prose-p:my-m prose-ul:my-m prose-ol:my-m prose-li:my-xxs prose-li:leading-relaxed [&_li>p]:my-zero [&>:first-child]:mt-zero"
      />
    </section>
  );
};
