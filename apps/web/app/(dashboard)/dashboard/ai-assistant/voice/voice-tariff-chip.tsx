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
      "bg-well text-foreground inline-flex items-center rounded-lg px-2.5 py-1 text-xs font-bold tabular-nums",
      className,
    )}
  >
    {children}
  </span>
);
