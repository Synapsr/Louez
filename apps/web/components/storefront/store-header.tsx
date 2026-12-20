"use client";

import type { ReactNode } from "react";

import { ArrowLeftIcon, LockIcon, PhoneIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { cn } from "@louez/utils";

import { CartTrigger } from "@/components/storefront/cart/cart-trigger";
import { HeaderAccountButton } from "@/components/storefront/shell/header-account-button";
import { HeaderSearchCapsule } from "@/components/storefront/shell/header-search-capsule";
import { StoreLogo } from "@/components/storefront/shell/store-logo";
import { useHeaderSearchVisible } from "@/components/storefront/shell/use-header-search-visible";
import { useChromeVariant } from "@/components/storefront/shell/use-chrome-variant";
import { useWindowScrolled } from "@/hooks/use-window-scrolled";
import type { RentalPeriodRules } from "@/lib/utils/util.rental-period";

interface StoreHeaderProps {
  storeName: string;
  logoUrl?: string | null;
  /** Store phone behind a call button; null hides it. */
  phone?: string | null;
  /**
   * The store's own website, when the storefront is the booking module of a
   * larger site: shown as a "back to the website" link before the logo.
   */
  websiteUrl?: string | null;
  /** Initials of the signed-in customer, computed on the server. */
  customerInitials?: string | null;
  customerIdentity?: { firstName: string; lastName: string; email: string } | null;
  /** Store-relative home href; the marketplace keeps its channel param. */
  homeHref?: string;
  homePrefetch?: boolean;
  /** Sales-channel badge next to the logo (marketplace). */
  channelBadge?: ReactNode;
  /** Store rules the period picker validates against. */
  periodRules: RentalPeriodRules;
  showAccount?: boolean;
  /** Disable account prefetching in previews with no live customer routes. */
  accountPrefetch?: boolean;
  showCart?: boolean;
  /** The checkout's "secure payment" line: off when the store only takes requests. */
  showSecurePayment?: boolean;
  /** Controlled alternatives for previews that have no live cart or router state. */
  searchControl?: ReactNode;
  cartControl?: ReactNode;
}

/** Shared store navigation. */
export const StoreHeader = ({
  storeName,
  logoUrl,
  phone,
  websiteUrl,
  customerInitials,
  customerIdentity,
  homeHref = "/",
  homePrefetch,
  channelBadge,
  periodRules,
  showAccount = true,
  accountPrefetch,
  showCart = true,
  showSecurePayment = true,
  searchControl,
  cartControl,
}: StoreHeaderProps) => {
  const t = useTranslations("storefront");
  const variant = useChromeVariant();
  const scrolled = useWindowScrolled();
  // The search starts out on the phone everywhere but the home, whose hero
  // already carries the period search.
  const mobileSearchVisible = useHeaderSearchVisible({ showAtTop: variant !== "transparent" });
  const showCapsule = variant !== "compact";

  return (
    <header
      data-slot="store-header"
      data-variant={variant}
      className={cn(
        "sticky top-0 z-40 edge-b-s bg-background transition-colors duration-200",
        scrolled ? "border-border" : "border-transparent",
      )}
    >
      <div className="mx-auto max-w-7xl px-xl sm:px-xxl lg:px-[calc(var(--space-xxl)*4/3)]">
        <div
          className={cn(
            "flex flex-wrap items-center gap-x-m md:h-18 md:flex-nowrap md:gap-x-l",
            showCapsule ? "py-l md:py-zero" : "h-14 md:h-16",
          )}
        >
          <div className="order-1 flex h-11 min-w-0 items-center gap-m md:h-auto">
            {websiteUrl ? (
              <a
                href={websiteUrl}
                rel="noopener noreferrer"
                aria-label={t("header.backToWebsite")}
                className="flex h-9 shrink-0 items-center gap-s corner-full edge-s border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none max-md:w-9 max-md:justify-center md:px-l md:text-body-m md:font-medium"
              >
                <ArrowLeftIcon aria-hidden className="size-4" />
                <span className="hidden md:inline">{t("header.backToWebsite")}</span>
              </a>
            ) : null}
            <StoreLogo
              storeName={storeName}
              logoUrl={logoUrl}
              href={homeHref}
              prefetch={homePrefetch}
              className="shrink-0"
            />
            {channelBadge ? <div className="hidden shrink-0 sm:block">{channelBadge}</div> : null}
          </div>

          {variant === "compact" ? (
            showSecurePayment ? (
              <div className="order-2 ml-auto flex items-center gap-s text-body-s text-muted-foreground">
                <LockIcon aria-hidden className="size-4" />
                <span className="hidden sm:inline">{t("header.secure")}</span>
              </div>
            ) : null
          ) : (
            <>
              {showCapsule ? (
                <div
                  className={cn(
                    "order-3 grid w-full transition-[grid-template-rows,opacity,visibility] duration-200 ease-out motion-reduce:transition-none md:visible md:absolute md:top-1/2 md:left-1/2 md:block md:max-w-sm md:-translate-x-1/2 md:-translate-y-1/2 md:opacity-100 lg:max-w-xl",
                    mobileSearchVisible
                      ? "visible grid-rows-[1fr] opacity-100"
                      : "invisible grid-rows-[0fr] opacity-0",
                  )}
                >
                  <div className="min-h-0 overflow-hidden md:overflow-visible">
                    <div className="pt-m md:pt-zero">
                      {searchControl ?? (
                        <HeaderSearchCapsule rules={periodRules} className="w-full" />
                      )}
                    </div>
                  </div>
                </div>
              ) : null}
              <nav
                aria-label={t("header.menu")}
                className="order-2 ml-auto flex items-center gap-xs md:order-3"
              >
                {phone ? (
                  <a
                    href={`tel:${phone}`}
                    aria-label={t("header.call")}
                    className="flex size-12 items-center justify-center corner-full text-foreground transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    <PhoneIcon aria-hidden className="size-5" />
                  </a>
                ) : null}
                {showCart ? (cartControl ?? <CartTrigger />) : null}
                {showAccount ? (
                  <HeaderAccountButton
                    initials={customerInitials}
                    customer={customerIdentity}
                    prefetch={accountPrefetch}
                  />
                ) : null}
              </nav>
            </>
          )}
        </div>
      </div>
    </header>
  );
};
