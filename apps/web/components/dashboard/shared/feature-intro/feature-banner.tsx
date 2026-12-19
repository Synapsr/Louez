import type { ReactNode } from "react";

import { Check, CircleAlert, Clock } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@louez/ui";
import { IconTile, type IconTileProps } from "@louez/ui/components/icon-tile";
import { cn } from "@louez/utils";

/**
 * - `info`: started, the next move is the merchant's.
 * - `wait`: in the partner's hands, nothing to do.
 * - `alert`: blocked, the merchant must act.
 * - `ok`: done, with one last step at most.
 */
export type FeatureBannerTone = "info" | "wait" | "alert" | "ok";

/** Each tone's `Alert` wash and the tile that leads it. */
const TONES: Record<
  FeatureBannerTone,
  {
    alert: "neutral" | "warning" | "error" | "success";
    tile: Pick<IconTileProps, "tone" | "variant" | "shape">;
  }
> = {
  info: { alert: "neutral", tile: { tone: "primary", variant: "solid", shape: "square" } },
  wait: { alert: "warning", tile: { tone: "warning", variant: "soft", shape: "square" } },
  alert: { alert: "error", tile: { tone: "error", variant: "soft", shape: "square" } },
  ok: { alert: "success", tile: { tone: "success", variant: "solid", shape: "round" } },
};

const ICONS: Record<FeatureBannerTone, ReactNode> = {
  info: <Clock className="size-[18px]" strokeWidth={2.4} />,
  wait: <Clock className="size-[18px]" strokeWidth={2.4} />,
  alert: <CircleAlert className="size-[18px]" strokeWidth={2.4} />,
  ok: <Check className="size-5" strokeWidth={3} />,
};

interface FeatureBannerProps {
  tone: FeatureBannerTone;
  title: ReactNode;
  description?: ReactNode;
  /** One or two buttons: on the right of a wide card, full width under the text of a narrow one. */
  actions?: ReactNode;
  className?: string;
}

/**
 * Where the merchant stands in a feature's setup, as an `Alert` of its own: on
 * top of a `FeatureIntro`, or above a page. Part of the page rather than news,
 * so it carries no live role. Its layout follows the width of the nearest
 * `@container/feature`.
 */
export const FeatureBanner = ({
  tone,
  title,
  description,
  actions,
  className,
}: FeatureBannerProps) => (
  <Alert
    role={null}
    variant={TONES[tone].alert}
    className={cn(
      "min-w-0 grid-cols-[36px_minmax(0,1fr)] gap-x-xl gap-y-xs corner-xl py-xl",
      "@min-[40rem]/feature:grid-cols-[40px_minmax(0,1fr)_auto] @min-[40rem]/feature:items-center @min-[40rem]/feature:px-xxl @min-[40rem]/feature:py-xl",
      className,
    )}
  >
    <IconTile {...TONES[tone].tile} size="md" className="row-span-2 @min-[40rem]/feature:size-10">
      {ICONS[tone]}
    </IconTile>
    <AlertTitle className="col-start-2 min-w-0 self-center text-body-m font-heavy">
      {title}
    </AlertTitle>
    {description && (
      <AlertDescription className="col-start-2 min-w-0 text-current">
        {description}
      </AlertDescription>
    )}
    {actions && (
      <div
        className={cn(
          // Rounded rectangles, never pills, inside the alert's box (as
          // `AlertAction` does in the back office).
          "col-start-2 mt-m flex flex-wrap gap-m *:flex-1 in-[.theme-lagon]:*:data-[slot=button]:corner-s",
          "@min-[40rem]/feature:col-start-3 @min-[40rem]/feature:row-span-2 @min-[40rem]/feature:row-start-1 @min-[40rem]/feature:mt-zero @min-[40rem]/feature:justify-end @min-[40rem]/feature:*:flex-none",
        )}
      >
        {actions}
      </div>
    )}
  </Alert>
);
