import type { ReactNode } from "react";

import { cn } from "@louez/utils";

interface DesignSystemSpecimenProps {
  label: string;
  className?: string;
  children: ReactNode;
}

/** A row of specimens on the card surface, with what it shows in data type. */
export const DesignSystemSpecimen = ({ label, className, children }: DesignSystemSpecimenProps) => (
  <div className="space-y-s">
    <p className="text-muted-foreground font-data text-body-xs">{label}</p>
    <div
      className={cn(
        "bg-card shadow-card flex flex-wrap items-center gap-l corner-l p-xl",
        className,
      )}
    >
      {children}
    </div>
  </div>
);
