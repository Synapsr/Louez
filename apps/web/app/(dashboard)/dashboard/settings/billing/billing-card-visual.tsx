import { cn } from "@louez/utils";

/**
 * The billing card as a card, about as tall as the two lines beside it: the credit
 * card's shape and proportions, on the Outremer Ciel (a still, globals.css
 * `sky-ciel-outremer`) when one is on file, its last digits in white; a dashed
 * outline with a « + » when there is none, which adds one when `onAdd` is given; a
 * quiet ground when the card lives elsewhere.
 */
export const BillingCardVisual = ({
  kind,
  last4,
  expired = false,
  onAdd,
  addLabel,
}: {
  kind: "saved" | "missing" | "elsewhere";
  last4?: string | null;
  expired?: boolean;
  /** Opens Stripe for a card, from the dashed outline. */
  onAdd?: () => void;
  /** What a screen reader hears for the outline's button. */
  addLabel?: string;
}) => {
  const shape = "relative aspect-[1.586] w-[88px] shrink-0 overflow-hidden corner-m";
  if (kind === "missing") {
    const outline = cn(
      shape,
      "border-border text-muted-foreground grid place-items-center border-[1.5px] border-dashed text-body-l",
    );
    return onAdd ? (
      <button
        type="button"
        onClick={onAdd}
        aria-label={addLabel}
        className={cn(
          outline,
          "hover:border-foreground/40 hover:text-foreground focus-visible:ring-ring/50 cursor-pointer outline-none transition-colors focus-visible:ring-[3px]",
        )}
      >
        +
      </button>
    ) : (
      <div aria-hidden className={outline}>
        +
      </div>
    );
  }
  if (kind === "elsewhere") {
    return (
      <div aria-hidden className={cn(shape, "bg-muted")}>
        <span className="bg-foreground/10 absolute top-[9px] left-[9px] h-[11px] w-[16px] corner-xs" />
      </div>
    );
  }
  return (
    <div
      aria-hidden
      className={cn(
        shape,
        "sky sky-ciel-outremer flex items-end p-s text-white shadow-raised",
        expired && "grayscale",
      )}
    >
      <span className="text-[11px] leading-none font-medium tracking-[0.08em] tabular-nums">
        •••• {last4 ?? "••••"}
      </span>
    </div>
  );
};
