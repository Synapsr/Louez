import { cn } from "@louez/utils";

import type { StoreHeroLayout } from "@/lib/utils/util.store-hero";

interface HeroLayoutSketchProps {
  layout: StoreHeroLayout;
  className?: string;
}

/** A thumbnail of one hero layout: where the photo goes, where the text goes. */
export const HeroLayoutSketch = ({ layout, className }: HeroLayoutSketchProps) => (
  <div
    aria-hidden
    className={cn(
      "flex aspect-16/9 w-full overflow-hidden",
      "corner-s edge-s p-s",
      "bg-background",
      className,
    )}
  >
    {layout === "cover" ? (
      <div
        className={cn(
          "relative flex flex-1 items-end overflow-hidden",
          "corner-s p-s",
          "bg-linear-to-t from-foreground/70 via-foreground/25 to-muted-foreground/30",
        )}
      >
        <div className="flex w-1/2 flex-col gap-xs">
          <div className="h-1.5 w-3/5 corner-full bg-background" />
          <div className="h-1 w-full corner-full bg-background/70" />
          <div className="mt-xxs h-3 w-full corner-s bg-background" />
        </div>
      </div>
    ) : (
      <div className="grid flex-1 grid-cols-2 gap-s">
        <div className="flex flex-col justify-center gap-xs pl-xxs">
          <div className="h-1.5 w-3/5 corner-full bg-foreground/80" />
          <div className="h-1 w-full corner-full bg-muted-foreground/50" />
          <div className="mt-xxs h-3 w-full corner-s edge-s bg-card" />
        </div>
        <div className="corner-s bg-linear-to-br from-muted-foreground/40 to-muted-foreground/20" />
      </div>
    )}
  </div>
);
