import type { ReactNode } from "react";

/**
 * A few figures as one list: label on the left, the figure on the right, a
 * hairline between them. Lighter than a grid of tiles inside a card.
 */
export const StatList = ({
  items,
}: {
  items: readonly { label: ReactNode; value: ReactNode }[];
}) => (
  <dl className="divide-y rounded-xl border">
    {items.map((item, index) => (
      <div className="flex items-baseline justify-between gap-4 px-3.5 py-2.5" key={index}>
        <dt className="text-muted-foreground text-sm">{item.label}</dt>
        <dd className="text-lg font-semibold tabular-nums">{item.value}</dd>
      </div>
    ))}
  </dl>
);
