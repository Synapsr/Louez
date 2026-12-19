import type { ReactNode } from "react";

import { IconTile, type IconTileProps } from "@louez/ui/components/icon-tile";
import { cn } from "@louez/utils";

/**
 * The tones of a home row's tile. Blue is something to do, green something
 * done, grey something to read, the warning tone something started and not
 * finished yet (its ring says how far); `photo` holds the gear's photos as
 * they are.
 */
export type HomeRowTileTone = "primary" | "success" | "muted" | "unfinished" | "photo";

const TILE_TONE: Record<HomeRowTileTone, NonNullable<IconTileProps["tone"]>> = {
  primary: "primary",
  success: "success",
  muted: "muted",
  unfinished: "warning",
  photo: "neutral",
};

/**
 * The 40px tile that leads a home row which is not a reservation (`IconTile`
 * `lg`): the same size as the product photos of the requests, so every row of
 * a card starts on one edge. The tone's flat wash; a step number reads in
 * heavy figures.
 */
export const HomeRowTile = ({
  tone,
  className,
  children,
}: {
  tone: HomeRowTileTone;
  className?: string;
  children: ReactNode;
}) => (
  <IconTile
    size="lg"
    tone={TILE_TONE[tone]}
    className={cn(
      // `flex`, a block in its row as before.
      "flex text-body-m font-heavy tabular-nums",
      // The photos sit on the card's own ground.
      tone === "photo" && "bg-card shadow-none",
      className,
    )}
  >
    {children}
  </IconTile>
);
