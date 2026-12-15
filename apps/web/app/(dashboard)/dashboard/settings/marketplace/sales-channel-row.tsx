import type { ReactNode } from "react";

import { cn } from "@louez/utils";

interface SalesChannelRowProps {
  /** Logo or icon tile, already sized (`size-9`). */
  icon: ReactNode;
  /** Channel name, optionally already branded (a partner's logo). */
  name: ReactNode;
  badge?: ReactNode;
  description: string;
  /** Right-hand control, kept compact: a switch. */
  aside?: ReactNode;
  /** The channel's buttons and links, in a row under its description. */
  actions?: ReactNode;
  /** Optional details revealed under the description (status, offer, …). */
  children?: ReactNode;
  className?: string;
}

/**
 * One line of the sales-channel list. Every channel (reeent, the storefront,
 * the ones to come) shares this shape so the list reads as a single column of
 * comparable rows rather than a grid of unrelated cards. The rows sit in one
 * SettingsSection, split by its hairlines: no frame of their own. reeent's row
 * carries reeent's own look inside it (`MarketplaceChannelForm`).
 */
export const SalesChannelRow = ({
  icon,
  name,
  badge,
  description,
  aside,
  actions,
  children,
  className,
}: SalesChannelRowProps) => (
  <li className={cn("min-w-0", className)}>
    <div className="flex items-start gap-l sm:gap-xl">
      {icon}
      <div className="min-w-0 flex-1 space-y-xs">
        <div className="flex flex-wrap items-center gap-m">
          <h3 className="text-body-l font-heavy">{name}</h3>
          {badge}
        </div>
        <p className="text-muted-foreground max-w-prose text-body-m">{description}</p>
        {actions && <div className="flex flex-wrap items-center gap-m pt-m">{actions}</div>}
      </div>
      {aside && <div className="flex shrink-0 items-center gap-m">{aside}</div>}
    </div>
    {children && (
      <div className="mt-xl space-y-l @md/section:ps-[calc(var(--space-xxl)*2.25)]">{children}</div>
    )}
  </li>
);
