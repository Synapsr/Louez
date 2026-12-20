import type { ReactNode } from "react";

import { ActionBar } from "@louez/ui/components/action-bar";
import { cn } from "@louez/utils";

type StickyActionBarDesktop = "static" | "hidden";
type StickyActionBarPlacement = "sticky" | "fixed";

interface StickyActionBarProps {
  /**
   * At `lg` and up: `static` drops the bar back into the flow (a form's
   * submit row), `hidden` removes it (a product page whose desktop panel
   * already holds the button).
   */
  desktop?: StickyActionBarDesktop;
  /**
   * On phones: `sticky` needs no spacer but lands as soon as the end of its
   * column scrolls in, so it only suits a column that runs to the end of the
   * page. `fixed` holds the bar at the viewport edge past the store footer —
   * the caller owes the page the bar's height back.
   */
  placement?: StickyActionBarPlacement;
  className?: string;
  children: ReactNode;
}

/**
 * Bottom action bar for phones, on the shared `ActionBar`: holds the viewport
 * edge, clears the home indicator, one primary button (`h-12`).
 *
 * The `sticky` placement bleeds across the `StorefrontSection` gutter
 * (`-mx-4 sm:-mx-6`); a page with another gutter passes its own negative
 * margins through `className`. The advisor launcher lifts itself when
 * `[data-slot=action-bar]` is on the page.
 */
export const StickyActionBar = ({
  desktop = "static",
  placement = "sticky",
  className,
  children,
}: StickyActionBarProps) => (
  <ActionBar
    placement={placement}
    desktop={desktop}
    className={cn(
      "max-lg:**:data-[slot=button]:h-12 max-lg:**:data-[slot=button]:text-body-m max-lg:**:data-[slot=button]:font-heavy",
      placement === "sticky" && "-mx-xl mt-xxl sm:-mx-xxl",
      desktop === "static" && "lg:mt-xxl",
      className,
    )}
  >
    {children}
  </ActionBar>
);
