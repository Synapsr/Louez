import type { ReservationItem } from "./reservations-types";

/**
 * Every item a reservation takes, its quantity and its chosen options: the
 * tooltip over the products of a row in the list and the table, where the
 * row itself only has room for photos or a first name.
 */
export function ReservationItemsTooltipList({ items }: { items: ReservationItem[] }) {
  return (
    <ul className="space-y-m text-body-s">
      {items.map((item) => {
        const attrs = item.selectedAttributes;
        const hasAttrs = attrs && Object.keys(attrs).length > 0;
        return (
          <li key={item.id}>
            <div className="flex justify-between gap-xl">
              <span className="font-medium">{item.productSnapshot.name}</span>
              <span className="shrink-0 text-muted-foreground">×{item.quantity}</span>
            </div>
            {hasAttrs && (
              <div className="mt-xxs flex flex-wrap gap-xs">
                {Object.entries(attrs).map(([key, value]) => (
                  <span
                    key={key}
                    className="inline-flex items-center corner-s bg-muted px-s py-xxs text-body-xs text-muted-foreground"
                  >
                    {key}: {value}
                  </span>
                ))}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
