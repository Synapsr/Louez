import type { ReactNode } from "react";

import { cn } from "@louez/utils";

/**
 * A voice tariff ("20 crédits IA / mois", "3 crédits / minute d'appel"): the
 * same quiet chip as the presentation's price line, wherever a price is read.
 */
export const VoiceTariffChip = ({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) => (
  <span
    className={cn(
      "inline-flex items-center",
      "corner-m px-l py-xs",
      "text-body-s font-heavy tabular-nums",
      "bg-muted text-foreground",
      className,
    )}
  >
    {children}
  </span>
);
