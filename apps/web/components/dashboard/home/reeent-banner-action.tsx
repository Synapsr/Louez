"use client";

import type { ComponentProps, ReactNode } from "react";

import { ArrowRight } from "lucide-react";

import { Button } from "@louez/ui";
import { cn } from "@louez/utils";

/**
 * An offer tile's single action, written as a link in the brand's readable
 * colour: the window already draws the eye, and "Nouvelle réservation" stays
 * the screen's one filled button.
 */
export const ReeentBannerAction = ({
  className,
  children,
  icon = <ArrowRight />,
  ...props
}: ComponentProps<typeof Button> & { icon?: ReactNode }) => (
  <Button
    variant="link"
    size="sm"
    className={cn(
      "text-reeent-ink h-auto px-0 font-medium in-[.theme-lagon]:h-auto in-[.theme-lagon]:px-0",
      "[&_svg]:transition-transform [&_svg]:duration-150 hover:[&_svg]:translate-x-0.5 motion-reduce:[&_svg]:transition-none",
      className,
    )}
    {...props}
  >
    {children}
    {icon}
  </Button>
);
