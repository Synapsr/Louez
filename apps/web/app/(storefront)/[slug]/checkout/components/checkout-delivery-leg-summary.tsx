import { Badge } from "@louez/ui";

/**
 * The same distance/fee badge, with or without a map underneath it. On the map
 * it sits beside the round map controls, so it takes their opaque pill surface.
 */
export const CheckoutDeliveryLegSummary = ({ summary }: { summary: string | null }) =>
  summary ? (
    <Badge variant="overlay" className="corner-full px-l py-xs text-body-s tabular-nums">
      {summary}
    </Badge>
  ) : null;
