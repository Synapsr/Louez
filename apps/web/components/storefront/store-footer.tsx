"use client";

import { MailIcon, MapPinIcon, PhoneIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { isSupportedLocale, type StoreSocialLinks } from "@louez/types";
import { cn } from "@louez/utils";

import { SOCIAL_NETWORK_LABELS, SocialNetworkIcon } from "@/components/shared/social-network-icon";
import { useChromeVariant } from "@/components/storefront/shell/use-chrome-variant";
import { StorefrontLink } from "@/components/storefront/ui/storefront-link";
import { LanguageSwitcher } from "@/components/ui/language-switcher";
import { resolveLouezCreditHref, type LouezCreditTarget } from "@/lib/storefront/util.louez-credit";
import { resolveStoreSocialLinks } from "@/lib/utils/util.store-social-links";

interface StoreFooterProps {
  storeName: string;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  /** Public profiles, shown as icon links under the contact rows. */
  social?: StoreSocialLinks | null;
  /** Free text before the copyright line (SIRET, accreditation, affiliation). */
  footerNote?: string | null;
  showAccount?: boolean;
  /** Preview controls; production keeps its navigation and language selector. */
  linkPrefetch?: boolean;
  showLanguageSwitcher?: boolean;
  /**
   * Louez Cloud: the "Powered by" credit names the store's trade and links its
   * louez.io page. Null or absent (self-hosted, landing demos): the plain louez.io link.
   */
  louezCredit?: LouezCreditTarget | null;
  /** Ultra white-label storefronts omit the "Powered by Louez" footer signature. */
  hideLouezBranding?: boolean;
}

const LINK_CLASS_NAME =
  "inline-flex min-h-11 items-center text-body-m text-foreground/60 transition-colors hover:text-foreground sm:min-h-9";
const HEADING_CLASS_NAME = "text-body-s font-heavy tracking-wider text-foreground uppercase";
/** Pulled back by the icon's inset so the glyphs line up with the rows above. */
const SOCIAL_LIST_CLASS_NAME = "-ms-l flex flex-wrap items-center sm:-ms-l";
const SOCIAL_LINK_CLASS_NAME =
  "flex size-11 items-center justify-center corner-full text-foreground/60 transition-colors hover:text-foreground sm:size-9";

/**
 * Footer on the muted band: contact, navigation, legal, account. Two columns
 * on phones, four from `sm`. Checkout gets the minimal variant
 * (legal links and copyright only) so nothing competes with the form.
 */
export const StoreFooter = ({
  storeName,
  email,
  phone,
  address,
  social,
  footerNote,
  showAccount = true,
  linkPrefetch,
  showLanguageSwitcher = true,
  louezCredit,
  hideLouezBranding = false,
}: StoreFooterProps) => {
  const t = useTranslations("storefront.footer");
  const locale = useLocale();
  const variant = useChromeVariant();
  const currentYear = new Date().getFullYear();
  const socialLinks = resolveStoreSocialLinks(social);
  const note = footerNote?.trim();

  const legalLinks = (
    <nav aria-label={t("legalInfo")} className="flex flex-col">
      <StorefrontLink prefetch={linkPrefetch} href="/terms" className={LINK_CLASS_NAME}>
        {t("cgv")}
      </StorefrontLink>
      <StorefrontLink prefetch={linkPrefetch} href="/legal" className={LINK_CLASS_NAME}>
        {t("legalNotice")}
      </StorefrontLink>
    </nav>
  );

  const bottomRow = (
    <div
      className={cn(
        "flex flex-col items-start gap-l",
        "text-body-s",
        "text-foreground/60",
        "sm:flex-row sm:items-center sm:justify-between",
        variant !== "compact" && "mt-[calc(var(--space-xxl)*4/3)] edge-t-s pt-xxl",
      )}
    >
      <div className="flex flex-col gap-xs">
        {note ? <p className="text-body-s text-foreground/60 whitespace-pre-line">{note}</p> : null}
        <p>
          &copy; {currentYear} {storeName}. {t("allRightsReserved")}
        </p>
      </div>
      <div className="flex items-center gap-l">
        {showLanguageSwitcher ? (
          <>
            <LanguageSwitcher
              variant="compact"
              className="text-foreground/60 hover:text-foreground"
            />
            {!hideLouezBranding ? <span aria-hidden>·</span> : null}
          </>
        ) : null}
        {!hideLouezBranding ? (
          <p>
            {t("poweredBy")}{" "}
            {louezCredit ? (
              // Followed, with the referrer (the storefront's origin, by the referrer policy) so
              // louez.io's analytics count the visits each storefront sends.
              <a
                href={resolveLouezCreditHref(
                  louezCredit,
                  isSupportedLocale(locale) ? locale : louezCredit.fallbackLocale,
                )}
                target="_blank"
                rel="noopener"
                className="font-medium text-foreground hover:underline"
              >
                {t(`louezCredit.${louezCredit.trade ?? "home"}`)}
              </a>
            ) : (
              <a
                href="https://louez.io"
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-foreground hover:underline"
              >
                Louez.io
              </a>
            )}
          </p>
        ) : null}
      </div>
    </div>
  );

  if (variant === "compact") {
    return (
      <footer data-slot="store-footer" className="bg-muted py-xxl">
        <div
          className={cn(
            "flex w-full max-w-7xl flex-col gap-l",
            "mx-auto px-xl",
            "sm:px-xxl lg:px-[calc(var(--space-xxl)*4/3)]",
          )}
        >
          <div className="flex flex-wrap gap-x-xxl">{legalLinks}</div>
          {bottomRow}
        </div>
      </footer>
    );
  }

  return (
    <footer
      data-slot="store-footer"
      className="bg-muted py-[calc(var(--space-xxl)*4/3)] sm:py-[calc(var(--space-xxl)*2)]"
    >
      <div className="mx-auto w-full max-w-7xl px-xl sm:px-xxl lg:px-[calc(var(--space-xxl)*4/3)]">
        <div className="grid grid-cols-2 gap-x-xxl gap-y-[calc(var(--space-xxl)*4/3)] sm:grid-cols-4">
          <div className="col-span-2 flex flex-col gap-l sm:col-span-1">
            <p className="text-body-l font-heavy text-foreground">{storeName}</p>
            <div className="flex flex-col text-body-m">
              {email ? (
                <a href={`mailto:${email}`} className={cn(LINK_CLASS_NAME, "gap-m")}>
                  <MailIcon aria-hidden className="size-4 shrink-0" />
                  <span className="truncate">{email}</span>
                </a>
              ) : null}
              {phone ? (
                <a href={`tel:${phone}`} className={cn(LINK_CLASS_NAME, "gap-m")}>
                  <PhoneIcon aria-hidden className="size-4 shrink-0" />
                  {phone}
                </a>
              ) : null}
              {address ? (
                <a
                  href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cn(LINK_CLASS_NAME, "items-start gap-m py-m")}
                >
                  <MapPinIcon aria-hidden className="mt-xxs size-4 shrink-0" />
                  <span className="whitespace-pre-line">{address}</span>
                </a>
              ) : null}
            </div>
            {socialLinks.length > 0 ? (
              <ul className={SOCIAL_LIST_CLASS_NAME}>
                {socialLinks.map(({ network, url }) => (
                  <li key={network}>
                    <a
                      href={url}
                      target="_blank"
                      rel="me noopener noreferrer"
                      aria-label={SOCIAL_NETWORK_LABELS[network]}
                      className={SOCIAL_LINK_CLASS_NAME}
                    >
                      <SocialNetworkIcon network={network} className="size-5 sm:size-4" />
                    </a>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          <div className="flex flex-col gap-m">
            <p className={HEADING_CLASS_NAME}>{t("navigation")}</p>
            <nav aria-label={t("navigation")} className="flex flex-col">
              <StorefrontLink prefetch={linkPrefetch} href="/catalog" className={LINK_CLASS_NAME}>
                {t("catalog")}
              </StorefrontLink>
              <StorefrontLink prefetch={linkPrefetch} href="/about" className={LINK_CLASS_NAME}>
                {t("about")}
              </StorefrontLink>
              <StorefrontLink prefetch={linkPrefetch} href="/#reviews" className={LINK_CLASS_NAME}>
                {t("reviews")}
              </StorefrontLink>
              <StorefrontLink prefetch={linkPrefetch} href="/contact" className={LINK_CLASS_NAME}>
                {t("contact")}
              </StorefrontLink>
            </nav>
          </div>

          <div className="flex flex-col gap-m">
            <p className={HEADING_CLASS_NAME}>{t("legalInfo")}</p>
            {legalLinks}
          </div>

          {showAccount ? (
            <div className="flex flex-col gap-m">
              <p className={HEADING_CLASS_NAME}>{t("account")}</p>
              <nav aria-label={t("account")} className="flex flex-col">
                <StorefrontLink
                  prefetch={linkPrefetch}
                  href="/account/login"
                  className={LINK_CLASS_NAME}
                >
                  {t("signIn")}
                </StorefrontLink>
                <StorefrontLink prefetch={linkPrefetch} href="/account" className={LINK_CLASS_NAME}>
                  {t("myReservations")}
                </StorefrontLink>
              </nav>
            </div>
          ) : null}
        </div>

        {bottomRow}
      </div>
    </footer>
  );
};
