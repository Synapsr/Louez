"use client";

import type { ReactNode } from "react";

import { ChevronDown } from "lucide-react";

import { DropdownMenu, DropdownMenuTrigger, Spinner } from "@louez/ui";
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
  /** `default` matches the header (36 px); `lg` matches a large Button. */
  size?: "default" | "lg";
  className?: string;
}

const segment =
  "flex items-center outline-hidden transition-colors duration-150 hover:bg-primary-foreground/10 focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/40 disabled:pointer-events-none in-[.theme-lagon]:hover:bg-action-hover in-[.theme-lagon]:focus-visible:ring-2 in-[.theme-lagon]:focus-visible:ring-ring";

/**
 * One button in two parts, as « + Nouvelle réservation » in the dashboard
 * header: the main action, and a narrow chevron opening the related ones. The
 * shell carries the primary look (gradient, radius, shadow) once so the halves
 * read as one control; each half only lightens on hover. In the back office
 * the shell is the main action's ink pill, flat, as `Button` default.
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
}: SplitButtonProps) => (
  <div
    className={cn(
      "inline-flex items-stretch overflow-hidden rounded-[10px] bg-linear-to-b from-primary/90 to-primary font-bold text-primary-foreground text-sm shadow-[0_1px_2px_--theme(--color-black/12%),inset_0_1px_0_--theme(--color-white/28%)]",
      "in-[.theme-lagon]:rounded-full in-[.theme-lagon]:bg-action in-[.theme-lagon]:bg-none in-[.theme-lagon]:font-medium in-[.theme-lagon]:text-action-foreground in-[.theme-lagon]:shadow-none",
      size === "lg" ? "h-10 in-[.theme-lagon]:h-11" : "h-9",
      disabled && "opacity-64",
      className,
    )}
  >
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || isPending}
      aria-busy={isPending || undefined}
      className={cn(segment, "min-w-0 flex-1 justify-center gap-2 ps-3.5 pe-3 in-[.theme-lagon]:ps-4")}
    >
      {isPending && <Spinner className="size-4" />}
      {children}
    </button>
    <span aria-hidden className="my-2 w-px bg-primary-foreground/25 in-[.theme-lagon]:bg-action-foreground/20" />
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            aria-label={menuLabel}
            disabled={disabled || isPending}
            className={cn(segment, "px-2.5 in-[.theme-lagon]:ps-2 in-[.theme-lagon]:pe-3")}
          />
        }
      >
        <ChevronDown className="size-4 opacity-90" />
      </DropdownMenuTrigger>
      {menu}
    </DropdownMenu>
  </div>
);
