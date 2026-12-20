"use client";

import type { ComponentType } from "react";

interface ProductFormKindChipProps {
  icon: ComponentType<{ className?: string }>;
  label: string;
}

/** A pricing kind or stock option named with the icon of its choice card. */
export const ProductFormKindChip = ({ icon: Icon, label }: ProductFormKindChipProps) => (
  <span className="bg-background inline-flex items-center gap-s justify-self-start corner-s edge-s px-m py-xs text-body-s whitespace-nowrap">
    <Icon className="text-muted-foreground size-3.5 shrink-0" />
    {label}
  </span>
);
