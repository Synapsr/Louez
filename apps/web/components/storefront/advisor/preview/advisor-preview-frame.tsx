"use client";

import type { CSSProperties, ReactNode } from "react";

import { LockIcon, ShoppingBagIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { cn } from "@louez/utils";
import { IconTile } from "@louez/ui/components/icon-tile";

import { getStoreThemeVariables, type StoreThemeInput } from "@/lib/theme/util.store-theme";

type ThemeStyle = CSSProperties & Record<`--${string}`, string>;

interface AdvisorPreviewFrameProps {
  storeName: string;
  logoUrl: string | null;
  theme: StoreThemeInput;
  /** The checkout header shows "Paiement sécurisé" instead of the cart. */
  checkout?: boolean;
  label: string;
  children: ReactNode;
}

/**
 * A slice of the storefront in its own colours and mode, scoped to this box
 * (the storefront sets the same variables on its root). Nothing inside can
 * be focused or clicked: it is a picture of the storefront, not a copy.
 */
export const AdvisorPreviewFrame = ({
  storeName,
  logoUrl,
  theme,
  checkout = false,
  label,
  children,
}: AdvisorPreviewFrameProps) => {
  const t = useTranslations("storefront.header");
  const variables = getStoreThemeVariables(theme);
  // Runtime tenant colour: the storefront shell sets the same variables.
  const themeStyle: ThemeStyle | undefined = variables ? { ...variables } : undefined;

  return (
    <div
      role="img"
      aria-label={label}
      style={themeStyle}
      className={cn(
        // `.light` too: a light store keeps its palette inside a dark dashboard.
        theme.mode === "dark" ? "dark" : "light",
        "@container/advisor-preview relative isolate flex min-h-136 flex-col overflow-hidden [font-family:var(--font-sans)]",
        "corner-xl edge-s",
        "bg-background text-foreground shadow-card select-none",
      )}
    >
      <div inert className="flex flex-1 flex-col">
        <div className="flex h-13 shrink-0 items-center justify-between gap-l edge-b-s px-xl">
          {logoUrl ? (
            <img src={logoUrl} alt="" className="h-7 w-auto max-w-28 object-contain" />
          ) : (
            <span className="truncate text-body-m font-heavy tracking-xs">{storeName}</span>
          )}
          {checkout ? (
            <span className="flex shrink-0 items-center gap-s text-body-s text-muted-foreground">
              <LockIcon aria-hidden className="size-3.5" />
              {t("secure")}
            </span>
          ) : (
            <IconTile size="sm" shape="round" variant="key">
              <ShoppingBagIcon />
            </IconTile>
          )}
        </div>
        <div className="relative flex flex-1 flex-col">{children}</div>
      </div>
    </div>
  );
};
