import type { ReactNode } from "react";

import {
  DescriptionDetails,
  DescriptionItem,
  DescriptionList,
  DescriptionTerm,
} from "@louez/ui/components/description-list";

/**
 * A few figures as one list: label on the left, the figure on the right, a
 * hairline between them. Lighter than a grid of tiles inside a card.
 */
export const StatList = ({
  items,
}: {
  items: readonly { label: ReactNode; value: ReactNode }[];
}) => (
  <DescriptionList className="gap-zero divide-y corner-l edge-s">
    {items.map((item, index) => (
      <DescriptionItem className="px-xl py-l" key={index}>
        <DescriptionTerm>{item.label}</DescriptionTerm>
        <DescriptionDetails className="text-body-l font-heavy">{item.value}</DescriptionDetails>
      </DescriptionItem>
    ))}
  </DescriptionList>
);
