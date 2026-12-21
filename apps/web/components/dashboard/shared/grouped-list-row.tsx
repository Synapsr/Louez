"use client";

import type { ComponentType, ReactNode } from "react";

import { ChevronRight } from "lucide-react";

import { ListItem, type ListItemProps } from "@louez/ui/components/list";
import { cn } from "@louez/utils";

type GroupedListRowProps = Omit<ListItemProps, "children" | "density" | "interactive"> & {
  /** A line icon at the head of the row, on the rows' icon column. */
  icon?: ComponentType<{ className?: string }>;
  /** Anything else at the head of the row (an avatar, a logo). */
  leading?: ReactNode;
  /** The row's label, with its second line if it has one. */
  children: ReactNode;
  /** A value, a badge or a control, before the chevron. */
  trailing?: ReactNode;
  /** The row opens a page: the chevron at its end. */
  chevron?: boolean;
  /**
   * The row opens or does something (rendered as a link or a button through
   * `render`): its pressed state. A row that only holds a control is static.
   */
  interactive?: boolean;
  /** Classes for the row's `<li>`, e.g. to hide it at a breakpoint. */
  itemClassName?: string;
};

/**
 * A row of a `GroupedListSection`: at least 48 px high, a pressed state rather
 * than a hover-only cue, so it reads the same under a finger and a pointer.
 * Render it as the link or the button it is with `render`; it brings its own
 * `<li>`.
 */
export const GroupedListRow = ({
  icon: Icon,
  leading,
  children,
  trailing,
  chevron = false,
  interactive = true,
  itemClassName,
  className,
  render,
  ...props
}: GroupedListRowProps) => (
  <li className={itemClassName}>
    <ListItem
      {...props}
      /* Drawn as the link or button it is; a static row is a plain block. */
      render={render ?? <div />}
      density="none"
      className={cn(
        "flex min-h-12 items-center gap-l",
        "px-xl py-l",
        "text-body-m font-medium",
        interactive &&
          "ease-lagon transition-colors duration-150 hover:bg-muted active:bg-well-hover",
        className,
      )}
    >
      {Icon && <Icon className="text-muted-foreground size-5 shrink-0" />}
      {leading}
      <span className="flex min-w-0 flex-1 items-center gap-s">{children}</span>
      {trailing}
      {chevron && <ChevronRight className="text-muted-foreground/70 size-4 shrink-0" aria-hidden />}
    </ListItem>
  </li>
);
