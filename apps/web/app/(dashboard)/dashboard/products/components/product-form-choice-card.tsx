"use client";

import { type ReactNode, useId } from "react";

import { Badge } from "@louez/ui";
import { InfoCircleIcon } from "@louez/ui/icons";
import { cn } from "@louez/utils";

interface ProductFormChoiceCardProps {
  /** An 18px outline icon, shown in a tile beside the text. */
  icon: ReactNode;
  title: string;
  /** One line: the card stays short enough for a row of options to scan. */
  description: string;
  badge?: string;
  /** A small control right after the title and badge, such as an info popover. */
  titleInfo?: ReactNode;
  /** A link under the description (e.g. « En savoir plus »), above the card's
   *  click target so it stays its own control. */
  link?: ReactNode;
  /** What choosing the card changes elsewhere, or why it is out of reach. Stays
   *  readable on a disabled card, since that is when it matters most. */
  note?: string;
  /** A small help button right after the title (and its info), above the
   *  card's click target so it stays its own control. Not at the card's end:
   *  a round icon there reads as the card's radio button. */
  action?: ReactNode;
  isCurrent?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  onSelect: () => void;
}

/**
 * One answer to a product-form question such as "how is the price computed?".
 * The whole card is the button. The icon tells the options apart at a glance;
 * examples live in a dialog by trade, so the card keeps to two short lines.
 */
export const ProductFormChoiceCard = ({
  icon,
  title,
  description,
  badge,
  titleInfo,
  link,
  note,
  action,
  isCurrent = false,
  disabled = false,
  invalid = false,
  onSelect,
}: ProductFormChoiceCardProps) => {
  const id = useId();
  const titleId = `${id}-title`;
  const descriptionId = `${id}-description`;
  const noteId = `${id}-note`;

  return (
    <div
      className={cn(
        "relative flex gap-l",
        "corner-m edge-s px-xl py-l",
        "bg-background transition-colors",
        !disabled && "hover:border-primary/48 hover:bg-accent/50",
        // Chosen as the calculation-mode cards: blue border, soft blue ground.
        isCurrent && "border-primary bg-primary/5 hover:border-primary hover:bg-primary/5",
        invalid &&
          "border-destructive/32 bg-destructive/4 hover:border-destructive/48 hover:bg-destructive/8",
      )}
    >
      <button
        type="button"
        onClick={onSelect}
        disabled={disabled}
        aria-labelledby={titleId}
        aria-describedby={note ? `${descriptionId} ${noteId}` : descriptionId}
        // One answer of the card group's radiogroup, as the calculation modes.
        role="radio"
        aria-checked={isCurrent}
        aria-invalid={invalid || undefined}
        className="focus-visible:ring-ring/50 absolute inset-0 corner-m outline-none focus-visible:ring-2 disabled:cursor-not-allowed"
      />

      <span
        aria-hidden
        className={cn(
          "flex size-8 shrink-0 items-center justify-center",
          "corner-s",
          "bg-muted text-foreground transition-colors",
          isCurrent && "bg-primary/10 text-primary",
          disabled && "opacity-50",
        )}
      >
        {icon}
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex min-h-5 flex-wrap items-center gap-x-m gap-y-xs">
          <p id={titleId} className={cn("text-body-m font-heavy", disabled && "opacity-50")}>
            {title}
          </p>
          {badge ? (
            <Badge variant="secondary" size="sm" className={cn(disabled && "opacity-50")}>
              {badge}
            </Badge>
          ) : null}
          {titleInfo ? <div className="relative z-10 flex">{titleInfo}</div> : null}
          {action ? <div className="relative z-10 flex">{action}</div> : null}
        </div>
        <p
          id={descriptionId}
          className={cn("text-muted-foreground mt-xxs text-body-s", disabled && "opacity-50")}
        >
          {description}
        </p>
        {link ? <div className="relative z-10 mt-xs flex">{link}</div> : null}
        {note ? (
          <p id={noteId} className="text-foreground mt-s flex items-start gap-s text-body-s">
            <InfoCircleIcon className="text-info mt-px size-3.5 shrink-0" />
            {note}
          </p>
        ) : null}
      </div>

      {/* A real radio at the card's end, as the calculation-mode cards: empty
          until an answer is chosen, filled on the chosen card. */}
      <span
        aria-hidden
        className={cn(
          "flex size-4 shrink-0 items-center justify-center self-center",
          "corner-full edge-s",
          "transition-colors",
          isCurrent ? "border-primary" : "border-input",
          disabled && "opacity-50",
        )}
      >
        {isCurrent ? <span className="bg-primary size-2 corner-full" /> : null}
      </span>

    </div>
  );
};
