"use client";

import type { ReactNode } from "react";

import { ChevronDown } from "lucide-react";

import { Button, DropdownMenu, DropdownMenuTrigger } from "@louez/ui";
import { ButtonGroup, ButtonGroupSeparator } from "@louez/ui/components/button-group";
import { cn } from "@louez/utils";

interface SplitButtonProps {
  /** The main action's content (icon and label). */
  children: ReactNode;
  /** The chevron's menu: a `DropdownMenuContent` with the other actions. */
  menu: ReactNode;
  /** The chevron's accessible name. */
  menuLabel: string;
  type?: "button" | "submit";
  onClick?: () => void;
  isPending?: boolean;
  disabled?: boolean;
  /** `default` matches the header (36 px); `lg` matches a large Button (40 px). */
  size?: "default" | "lg";
  /** Applied to the group: a height here (`max-sm:h-12`) sets both halves. */
  className?: string;
}

/**
 * One button in two parts, as « + Nouvelle réservation » in the dashboard
 * header: the main action, and a narrow chevron opening the related ones. Two
 * default `Button`s joined by a `ButtonGroup`, so each half has the Button's
 * own look, hover and focus in both scopes.
 *
 * Decisions kept from the hand-made version (tunable in Graphical): the halves
 * fill the group's height, so a caller's height reaches both; the separator is
 * the old faint line inset by `my-m`, drawn over a strip of the button's fill
 * so the inset does not open a notch between the halves.
 */
export const SplitButton = ({
  children,
  menu,
  menuLabel,
  type = "button",
  onClick,
  isPending = false,
  disabled = false,
  size = "default",
  className,
}: SplitButtonProps) => {
  const halfDisabled = disabled || isPending;

  return (
    // The menu's root renders nothing; its portal and focus guards land
    // outside the group, so the chevron stays the group's last child.
    <DropdownMenu>
      <ButtonGroup className={cn(size === "lg" ? "h-10" : "h-9", className)}>
        <Button
          type={type}
          size={size}
          onClick={onClick}
          isPending={isPending}
          disabled={disabled}
          className="h-auto min-w-0 flex-1 gap-m ps-xl pe-l in-[.theme-lagon]:ps-xl in-[.theme-lagon]:pe-l"
        >
          {children}
        </Button>
        <span
          aria-hidden
          className={cn(
            "flex bg-primary",
            halfDisabled && "opacity-50",
          )}
        >
          <ButtonGroupSeparator className="my-m bg-primary-foreground/25 in-[.theme-lagon]:bg-primary-foreground/20" />
        </span>
        <DropdownMenuTrigger
          render={
            <Button
              size={size}
              aria-label={menuLabel}
              disabled={halfDisabled}
              className="h-auto px-l in-[.theme-lagon]:ps-m in-[.theme-lagon]:pe-l"
            />
          }
        >
          <ChevronDown className="size-4 opacity-90" />
        </DropdownMenuTrigger>
      </ButtonGroup>
      {menu}
    </DropdownMenu>
  );
};
