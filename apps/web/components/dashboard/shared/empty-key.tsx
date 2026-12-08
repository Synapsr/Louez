import type { ComponentType } from "react";

import { DialogIcon } from "@louez/ui";
import type { LineIconProps } from "@louez/ui/icons";
import { cn } from "@louez/utils";

/** A Nucleo UI Outline 18 icon (`@louez/ui/icons`, the nav's line set). */
export type LineIcon = ComponentType<LineIconProps & { strokeWidth?: number | string }>;

/**
 * The picture of an empty state: the white key (the dialogs' tile, a
 * half-pixel ring and a soft lift) holding the subject's line icon in ink,
 * the same glyph the nav shows for it. Flat like the rest of the interface:
 * the colour of the brand lives in the Lumières, not in the icons.
 * The 18px glyph drawn at 28px keeps a 2px stroke (1.3 on its own grid).
 */
export const EmptyKey = ({ icon: Icon, className }: { icon: LineIcon; className?: string }) => (
  <DialogIcon className={cn("mb-0", className)}>
    <Icon size={28} strokeWidth={1.3} aria-hidden />
  </DialogIcon>
);
