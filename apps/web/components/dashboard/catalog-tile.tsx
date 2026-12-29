import type { ElementType, ReactNode } from "react";

import Link from "next/link";

import { Badge } from "@louez/ui";
import { PlusIcon } from "@louez/ui/icons";
import { cn } from "@louez/utils";

/** One, two or three tiles a row, in a `@container/catalog`. */
export const CATALOG_GRID_CLASS =
  "grid grid-cols-1 gap-m @md/catalog:grid-cols-2 @3xl/catalog:grid-cols-3";

const TILE_CLASS =
  "flex min-w-0 flex-col gap-l corner-l p-l text-left outline-none transition-colors";
const PRESSABLE_CLASS = "hover:bg-muted/40 focus-visible:ring-ring focus-visible:ring-2";

export interface CatalogTileStatus {
  label: string;
}

interface CatalogTileProps {
  /** Where it opens. Without it, a plain line: what it names is not for this store. */
  href?: string;
  icon?: ElementType;
  logo?: string;
  /** The logo is a full square of its own, drawn to the tile's edges. */
  logoFill?: boolean;
  name: string;
  description: ReactNode;
  badge?: { label: string; variant: "progress" | "expired" | "secondary" };
  /** Something runs there: it takes the badge's place. */
  status?: CatalogTileStatus;
  onPrefetch?: () => void;
}

/** One service of a catalogue, one small card: the whole card opens it. */
export const CatalogTile = ({
  href,
  icon: Icon,
  logo,
  logoFill = false,
  name,
  description,
  badge,
  status,
  onPrefetch,
}: CatalogTileProps) => {
  const mark = Icon ? (
    <span className="bg-muted flex size-9 shrink-0 items-center justify-center corner-m">
      <Icon aria-hidden="true" className="size-4" />
    </span>
  ) : (
    <span
      className={cn(
        "bg-background size-9 shrink-0 overflow-hidden corner-m edge-s",
        !logoFill && "p-xs",
      )}
    >
      {logo && <img src={logo} alt="" className="size-full object-contain" />}
    </span>
  );
  const text = (
    <span className="min-w-0">
      <span className="block truncate font-medium">{name}</span>
      <span className="text-muted-foreground line-clamp-2 text-body-s">{description}</span>
    </span>
  );

  if (!href) {
    return (
      <div className="flex min-w-0 items-center gap-m">
        {mark}
        {text}
      </div>
    );
  }
  return (
    <Link
      href={href}
      onFocus={onPrefetch}
      onMouseEnter={onPrefetch}
      onTouchStart={onPrefetch}
      className={cn(TILE_CLASS, PRESSABLE_CLASS, "bg-card shadow-card")}
    >
      <span className="flex items-start justify-between gap-m">
        {mark}
        {status ? (
          <span className="flex items-center gap-s text-body-s">
            <span aria-hidden="true" className="bg-success size-1.5 corner-full" />
            {status.label}
          </span>
        ) : (
          badge && <Badge variant={badge.variant}>{badge.label}</Badge>
        )}
      </span>
      {text}
    </Link>
  );
};

interface CatalogRequestTileProps {
  name: string;
  description: string;
  onClick: () => void;
}

/** What the catalogue does not hold can be asked for: the last tile, dashed. */
export const CatalogRequestTile = ({ name, description, onClick }: CatalogRequestTileProps) => (
  <button
    type="button"
    onClick={onClick}
    className={cn(TILE_CLASS, PRESSABLE_CLASS, "text-muted-foreground border border-dashed")}
  >
    <span className="flex size-9 items-center justify-center corner-m border border-dashed">
      <PlusIcon aria-hidden="true" className="size-4" />
    </span>
    <span className="min-w-0">
      <span className="text-foreground block truncate font-medium">{name}</span>
      <span className="line-clamp-2 text-body-s">{description}</span>
    </span>
  </button>
);
