import { LogoIcon } from "@louez/ui";

import { cn } from "@louez/utils";

interface AppTileProps {
  /** Side in px; the corners follow (a home-screen squircle, 22.5%). */
  size: number;
  className?: string;
}

/**
 * The installed app's icon, drawn as it sits on a home screen: a white tile
 * with the hairline and soft neutral lift of `shadow-raised`, and the Louez
 * mark in the warm ink (#100e0b, the logo's day ink) at the centre, about 72% of the tile, as in the PWA icons, like the sidebar's
 * lockup. A home-screen icon does not follow the page's theme, so the tile
 * stays white with a dark mark at night too: the mark's ink is fixed here
 * instead of following `text-foreground`, which turns light in dark mode
 * (the theme has no ink token that stays dark at night). The PWA icons in
 * public/icons use the same ink.
 * Used by the install offer (account menu, dialog, settings) and the push
 * preview.
 */
export const AppTile = ({ size, className }: AppTileProps) => (
  <span
    aria-hidden
    className={cn(
      "relative inline-flex shrink-0 items-center justify-center overflow-hidden bg-white shadow-raised",
      className,
    )}
    style={{ width: size, height: size, borderRadius: size * 0.225 }}
  >
    {/* Sized by a `size-` class: menu rows shrink any svg without one to
        16px. */}
    <LogoIcon className="size-[72%] text-[#100e0b]" />
  </span>
);
