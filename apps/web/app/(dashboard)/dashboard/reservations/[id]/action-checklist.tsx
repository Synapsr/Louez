import { Check, type LucideIcon } from "lucide-react";
import { createContext, useContext, type ReactNode } from "react";

import { IconTile } from "@louez/ui/components/icon-tile";
import { cn } from "@louez/utils";

/**
 * What is left before a step of the reservation (the pickup, the closing), one
 * line per point with the button that settles it. A settled point stays in
 * the list, ticked, so the counter sees what was done.
 *
 * Colour carries one meaning only: green = settled. A point still to do is
 * neutral; urgency belongs to the wording, not to an orange wash.
 *
 * - `list` (the flat action card): one white panel ringed by a hairline
 *   (its stone tiles stay visible), lines separated by hairlines.
 * - `blocks` (a dialog): one tinted surface per point.
 */
type ChecklistVariant = "list" | "blocks";

const VariantContext = createContext<ChecklistVariant>("list");

export function ActionChecklist({
  title,
  variant = "list",
  className,
  children,
}: {
  title?: ReactNode;
  variant?: ChecklistVariant;
  className?: string;
  children: ReactNode;
}) {
  return (
    <VariantContext.Provider value={variant}>
      <section className={cn("space-y-m", className)}>
        {title && <p className="text-body-s font-heavy text-foreground/80">{title}</p>}
        <ul
          className={
            variant === "blocks"
              ? "space-y-m"
              : "divide-y divide-border/60 corner-l bg-card px-l shadow-hairline"
          }
        >
          {children}
        </ul>
      </section>
    </VariantContext.Provider>
  );
}

export function ActionChecklistItem({
  done,
  icon: Icon,
  label,
  detail,
  action,
  actionBelow = false,
}: {
  done: boolean;
  icon: LucideIcon;
  label: ReactNode;
  /** A second line: an amount, a date, what happens if skipped. */
  detail?: ReactNode;
  /** The button(s) that settle the point; hidden once it is settled. */
  action?: ReactNode;
  /**
   * Puts the buttons under the label, lined up with its text, instead of at
   * the end of the line: for a pair of buttons the line has no room for.
   */
  actionBelow?: boolean;
}) {
  const variant = useContext(VariantContext);
  const actions = !done && action;

  return (
    <li
      className={cn(
        "@container/check flex flex-wrap gap-x-l gap-y-m",
        actions && actionBelow ? "items-start" : "items-center",
        variant === "blocks" ? "corner-l bg-muted p-l" : "py-l",
      )}
    >
      <IconTile size="sm" tone={done ? "success" : "neutral"}>
        {done ? (
          <Check className="size-3.5" aria-hidden />
        ) : (
          <Icon className="size-3.5" aria-hidden />
        )}
      </IconTile>
      <div className="min-w-0 flex-1">
        <p
          className={cn(
            "text-body-m",
            done ? "text-muted-foreground" : "font-medium text-foreground",
          )}
        >
          {label}
        </p>
        {detail && <p className="text-body-s text-muted-foreground">{detail}</p>}
      </div>
      {/* Its own line, lined up with the text when the line leaves room for
          the widest button (« Envoyer pour signature », ~195px, after the
          44px tile and gap): in the narrow side card at 1024-1280 the text
          column was narrower than the button, which ran out of the card. */}
      {actions && actionBelow && (
        <div className="flex basis-full flex-wrap gap-s @min-[15rem]/check:ps-[calc(var(--space-xxl)*1.75)]">
          {action}
        </div>
      )}
      {/* At the end of the line. In the card's list the buttons share one
          width, so short ones (« Record », « Start ») start on one edge. */}
      {actions && !actionBelow && (
        <div
          className={cn(
            "ms-auto flex shrink-0 flex-wrap justify-end gap-s",
            variant === "list" && "min-w-24 *:data-[slot=button]:w-full",
          )}
        >
          {action}
        </div>
      )}
    </li>
  );
}
