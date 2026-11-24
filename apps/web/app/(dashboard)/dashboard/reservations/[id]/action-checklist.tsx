import { Check, type LucideIcon } from "lucide-react";
import { createContext, useContext, type ReactNode } from "react";

import { cn } from "@louez/utils";

/**
 * What is left before a step of the reservation (the pickup, the closing), one
 * line per point with the button that settles it. A settled point stays in
 * the list, ticked, so the counter sees what was done.
 *
 * Colour carries one meaning only: green = settled. A point still to do is
 * neutral; urgency belongs to the wording, not to an orange wash.
 *
 * - `list` (the action card, on its tinted mesh): one frosted panel, lines
 *   separated by hairlines, under the step's name.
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
      <section className={cn("space-y-2", className)}>
        {title && <p className="text-xs font-semibold text-foreground/80">{title}</p>}
        <ul
          className={
            variant === "blocks"
              ? "space-y-2"
              : "divide-y divide-border/60 rounded-xl bg-white/80 px-3 shadow-xs ring-1 ring-black/5 backdrop-blur-sm dark:bg-white/5 dark:ring-white/10"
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
        "flex flex-wrap gap-x-3 gap-y-2",
        actions && actionBelow ? "items-start" : "items-center",
        variant === "blocks" ? "rounded-xl bg-muted/60 p-3" : "py-2.5",
      )}
    >
      <span
        className={cn(
          "flex size-8 shrink-0 items-center justify-center rounded-lg",
          done
            ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-400"
            : "bg-muted text-foreground/75",
        )}
      >
        {done ? <Check className="size-3.5" aria-hidden /> : <Icon className="size-3.5" aria-hidden />}
      </span>
      <div className="min-w-0 flex-1">
        <p className={cn("text-sm", done ? "text-muted-foreground" : "font-medium text-foreground")}>
          {label}
        </p>
        {detail && <p className="text-xs text-muted-foreground">{detail}</p>}
        {actions && actionBelow && <div className="mt-2 flex flex-wrap gap-1.5">{action}</div>}
      </div>
      {actions && !actionBelow && (
        <div className="ms-auto flex shrink-0 flex-wrap justify-end gap-1.5">{action}</div>
      )}
    </li>
  );
}
