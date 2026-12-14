"use client";

import type { ComponentProps, ReactNode } from "react";
import { ChevronDown } from "lucide-react";

import {
  Button,
  Menu,
  MenuItem,
  MenuPopup,
  MenuTrigger,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@louez/ui";
import { ButtonGroup } from "@louez/ui/components/button-group";
import { cn } from "@louez/utils";

/**
 * A button inside a card or a row is a rounded rectangle, never a pill
 * (DA.md, « Rayons »): the concentric floor under a 16 px card's inset.
 */
export const IN_CARD_BUTTON = "corner-s in-[.theme-lagon]:corner-s";

/**
 * The warning's colour, for an action that forces past a blocking check
 * (« Accept anyway » on a stock shortfall; DA.md, « Couleurs »). An action
 * that only leaves points open stays ink: its label already counts them.
 */
export const WARNING_TONE =
  "bg-warning text-warning-foreground hover:bg-warning/90 in-[.theme-lagon]:bg-warning in-[.theme-lagon]:text-warning-foreground in-[.theme-lagon]:hover:bg-warning/88 in-[.theme-lagon]:active:bg-warning";

export interface SplitActionChoice {
  /** Stable: React's key and the item's `data-attr`. */
  id: string;
  label: ReactNode;
  disabledReason?: string;
  onSelect: () => void;
}

interface SplitActionProps {
  /** The main half's `data-attr` (`reservation-detail.<name>`); the chevron's ends in `-more`. */
  dataAttr: string;
  children: ReactNode;
  onMain: () => void;
  /** What the chevron offers. */
  more?: SplitActionChoice[];
  moreLabel: string;
  variant?: ComponentProps<typeof Button>["variant"];
  size?: ComponentProps<typeof Button>["size"];
  /** The touch target both halves take on a coarse pointer (the phone bar: 48 px). */
  touch?: ComponentProps<typeof Button>["touch"];
  /** The corners of both halves and of the group (its focus ring follows them). */
  shape?: string;
  /** Classes of both halves (tone). */
  className?: string;
  /** Classes of the main half only (width). */
  mainClassName?: string;
  groupClassName?: string;
  disabled?: boolean;
  isPending?: boolean;
}

/**
 * A split button: the action and a chevron opening its alternatives. The
 * group squares the inner corners only: the outer ones stay in every state,
 * the focus ring too (drawn by the group, on the same corners).
 */
export const SplitAction = ({
  dataAttr,
  children,
  onMain,
  more = [],
  moreLabel,
  variant = "default",
  size = "default",
  touch,
  shape = IN_CARD_BUTTON,
  className,
  mainClassName,
  groupClassName,
  disabled,
  isPending,
}: SplitActionProps) => {
  const main = (extra?: string) => (
    <Button
      variant={variant}
      size={size}
      touch={touch}
      disabled={disabled}
      isPending={isPending}
      data-attr={`reservation-detail.${dataAttr}`}
      className={cn(shape, className, extra)}
      onClick={onMain}
    >
      {children}
    </Button>
  );

  // Alone, the button is the group: its width, not the half's flex.
  if (more.length === 0) return main(groupClassName);

  return (
    <ButtonGroup className={cn(shape, groupClassName)}>
      {main(mainClassName)}
      <Menu>
        <Tooltip>
          <TooltipTrigger
            render={
              <MenuTrigger
                render={
                  <Button
                    variant={variant}
                    size={size}
                    touch={touch}
                    disabled={disabled || isPending}
                    aria-label={moreLabel}
                    data-attr={`reservation-detail.${dataAttr}-more`}
                    className={cn(
                      shape,
                      className,
                      "px-m in-[.theme-lagon]:px-m",
                      variant === "default" && "shadow-[inset_1px_0_0_--theme(--color-white/18%)]",
                      variant === "outline" && "ms-px",
                    )}
                  />
                }
              />
            }
          >
            <ChevronDown aria-hidden />
          </TooltipTrigger>
          <TooltipContent>{moreLabel}</TooltipContent>
        </Tooltip>
        <MenuPopup align="end" className="min-w-56">
          {more.map((item) => (
            <MenuItem
              key={item.id}
              disabled={Boolean(item.disabledReason)}
              data-attr={`reservation-detail.${item.id}`}
              onClick={item.onSelect}
            >
              <span className="flex min-w-0 flex-col">
                <span>{item.label}</span>
                {item.disabledReason ? (
                  <span className="text-body-s text-muted-foreground">{item.disabledReason}</span>
                ) : null}
              </span>
            </MenuItem>
          ))}
        </MenuPopup>
      </Menu>
    </ButtonGroup>
  );
};
