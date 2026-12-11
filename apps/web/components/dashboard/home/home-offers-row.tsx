import type { ReactNode } from "react";

import { WhatsNewHomeTile } from "./whats-new-home-tile";

/**
 * The home's row of next step cards (home-next-step.tsx), inside the home's
 * `@container/home`. From 55rem each card takes half the row, on the same
 * columns and gap as the cards below it; narrower, they stack at full width.
 * One card alone gets the latest "Nouveautés" entry beside it (`filler`)
 * rather than a hole; a second card hides it, and so does a featured card
 * (`data-featured`, HomeOfferTile), which spans the whole row. Without any
 * card the row goes. Decided by CSS, so a card closed or streamed in later
 * reflows it.
 */
export const HomeOffersRow = ({
  children,
  filler = <WhatsNewHomeTile />,
}: {
  children: ReactNode;
  /** The other half beside a single card that is not featured, from 55rem. */
  filler?: ReactNode;
}) => (
  <div
    data-home-offers
    className="hidden gap-xl has-[>[data-slot=home-offer-tile]]:grid lg:gap-xxl @min-[55rem]/home:grid-cols-2 [&:has(>[data-slot=home-offer-tile]~[data-slot=home-offer-tile])>[data-home-offer-filler]]:hidden [&:has(>[data-featured])>[data-home-offer-filler]]:hidden"
  >
    {children}
    <div data-home-offer-filler className="hidden *:h-full @min-[55rem]/home:block">
      {filler}
    </div>
  </div>
);
