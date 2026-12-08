"use client";

import type { ComponentProps, ReactNode } from "react";

import { ArrowRight } from "lucide-react";

import { Button } from "@louez/ui";
import { cn } from "@louez/utils";

import { HOME_TILE_ACTION_CLASS } from "./home-offer-tile";

/**
 * An offer tile's single action: the ink pill every offer tile carries
 * (`HOME_TILE_ACTION_CLASS`), so reeent's tiles speak like Louez's own.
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
    className={cn(HOME_TILE_ACTION_CLASS, className)}
    {...props}
  >
    {children}
    {icon}
  </Button>
);
