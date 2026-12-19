"use client";

import { cn } from "@louez/utils";

import { StorefrontLink } from "@/components/storefront/ui/storefront-link";

interface StoreLogoProps {
  storeName: string;
  logoUrl?: string | null;
  /** Store-relative home href; the marketplace keeps its channel param. */
  href?: string;
  className?: string;
  prefetch?: boolean;
}

/** Logo (or the store name) linking home; 44 px tall so it is a real target. */
export const StoreLogo = ({
  storeName,
  logoUrl,
  href = "/",
  className,
  prefetch,
}: StoreLogoProps) => (
  <StorefrontLink
    href={href}
    prefetch={prefetch}
    aria-label={storeName}
    className={cn(
      "flex min-h-11 min-w-0 items-center gap-m",
      "corner-m",
      "focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
      className,
    )}
  >
    {logoUrl ? (
      <img src={logoUrl} alt={storeName} className="h-8 w-auto max-w-32 object-contain md:h-9" />
    ) : (
      <span className="truncate text-body-l font-heavy">{storeName}</span>
    )}
  </StorefrontLink>
);
