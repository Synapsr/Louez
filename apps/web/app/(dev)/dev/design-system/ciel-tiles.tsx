import { cn } from "@louez/utils";

import type { CielSample } from "./design-system.constants";

interface CielTilesProps {
  ciels: readonly CielSample[];
}

/** Ciels as still tiles, each with its name and class on a label. */
export const CielTiles = ({ ciels }: CielTilesProps) => (
  <div className="grid grid-cols-2 gap-l sm:grid-cols-3 xl:grid-cols-6">
    {ciels.map((ciel) => (
      <div
        key={ciel.label}
        className={cn(
          "relative flex aspect-square w-full min-w-0 items-end overflow-hidden corner-l p-s shadow-card",
          ciel.className,
        )}
      >
        <p className="bg-card/90 max-w-full min-w-0 corner-m px-s py-xxs">
          <span className="block text-body-s font-medium text-pretty">{ciel.label}</span>
          <span className="text-muted-foreground block font-data text-body-xxs text-pretty">
            {ciel.note}
          </span>
        </p>
      </div>
    ))}
  </div>
);
