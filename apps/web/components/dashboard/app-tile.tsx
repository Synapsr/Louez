import Image from "next/image";

import { cn } from "@louez/utils";

interface AppTileProps {
  /** Side in px; the corners follow (a home-screen squircle, 22.5%). */
  size: number;
  className?: string;
}

/**
 * The installed app's own icon (the PWA's icon-192), drawn as it will sit on
 * a home screen: white tile, hairline, a soft neutral shadow. Used by the
 * install offer (account menu, dialog, settings) and the push preview.
 */
export const AppTile = ({ size, className }: AppTileProps) => (
  <span
    aria-hidden
    className={cn(
      "relative inline-flex shrink-0 overflow-hidden bg-white shadow-raised",
      className,
    )}
    style={{ width: size, height: size, borderRadius: size * 0.225 }}
  >
    <Image alt="" height={size} src="/icons/icon-192.png" width={size} />
  </span>
);
