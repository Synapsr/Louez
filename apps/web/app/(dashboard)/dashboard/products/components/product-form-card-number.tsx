interface ProductFormCardNumberProps {
  value: number;
}

/**
 * The form asks four questions in the order a rental company thinks them
 * through (what, how much, how many, what goes with it): each card title
 * carries its number.
 */
export const ProductFormCardNumber = ({ value }: ProductFormCardNumberProps) => (
  <span
    aria-hidden
    data-slot="card-number"
    className="bg-muted text-foreground inline-grid size-5.5 shrink-0 place-items-center corner-full text-body-s font-heavy tabular-nums"
  >
    {value}
  </span>
);
