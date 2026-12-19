import { Calendar, ChevronsUpDown, Plus } from "lucide-react";

import { cn } from "@louez/utils";

export type CustomerFormInputPreviewKind =
  | "text"
  | "textarea"
  | "select"
  | "date"
  | "switch"
  | "button";

interface CustomerFormInputPreviewProps {
  kind: CustomerFormInputPreviewKind;
  /** The form's own placeholder, or the button's text. */
  placeholder?: string;
  /** After a number, inside the input ("cm"). */
  unit?: string | null;
}

/** The input's frame, drawn with the tokens of `Input`: the row reads like the form. */
const FRAME =
  "border-input bg-background text-muted-foreground/85 flex w-full min-w-0 items-center gap-m corner-m edge-s px-l text-body-m shadow-none dark:bg-input/32";

/**
 * An empty input as the customer form draws it, only to be looked at: the
 * same frame whatever the field, with what tells its kind apart (a chevron
 * for a list, a calendar for a date, a switch for yes/no).
 */
export const CustomerFormInputPreview = ({
  kind,
  placeholder,
  unit,
}: CustomerFormInputPreviewProps) => {
  if (kind === "button") {
    return (
      <span
        className={cn(
          "inline-flex h-8 items-center gap-xs self-start",
          "corner-m edge-s px-l",
          "text-body-s font-medium",
          "border-border bg-background text-foreground",
          "dark:border-input dark:bg-input/30",
        )}
      >
        <Plus aria-hidden className="size-4" />
        {placeholder}
      </span>
    );
  }

  if (kind === "textarea") {
    return (
      <span className={cn(FRAME, "h-16 items-start py-m")}>
        <span className="truncate">{placeholder}</span>
      </span>
    );
  }

  return (
    <span className={cn(FRAME, "h-9")}>
      <span className="min-w-0 flex-1 truncate">{placeholder}</span>
      {unit && <span className="text-muted-foreground shrink-0">{unit}</span>}
      {kind === "select" && <ChevronsUpDown aria-hidden className="size-4 shrink-0 opacity-72" />}
      {kind === "date" && <Calendar aria-hidden className="size-4 shrink-0 opacity-72" />}
      {kind === "switch" && (
        <span
          aria-hidden
          className={cn("flex h-4 w-7 shrink-0 items-center", "corner-full p-xxs", "bg-input")}
        >
          <span className="bg-background size-3 corner-full shadow-hairline" />
        </span>
      )}
    </span>
  );
};
