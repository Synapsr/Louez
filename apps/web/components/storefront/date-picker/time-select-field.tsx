"use client";

import { ClockIcon } from "lucide-react";

import { Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@louez/ui";
import { cn } from "@louez/utils";

interface TimeSelectFieldProps {
  id: string;
  label: string;
  slots: string[];
  value: string;
  onSelect: (time: string) => void;
  /** Shown in the trigger when the day has no slot (store closed). */
  emptyMessage: string;
  /** The calendar's next tap fills this field's day: the field stands out. */
  expected?: boolean;
  /** `inline`: label beside the select (popover); `stacked`: label above a full-width select (sheet). */
  layout?: "inline" | "stacked";
  className?: string;
}

/**
 * One time field ("Retrait 09:00"), the same select the dashboard picker
 * uses. It can be set before its day: the day only narrows it to open slots.
 */
export const TimeSelectField = ({
  id,
  label,
  slots,
  value,
  onSelect,
  emptyMessage,
  expected = false,
  layout = "inline",
  className,
}: TimeSelectFieldProps) => {
  const isEmpty = slots.length === 0;
  const stacked = layout === "stacked";

  return (
    <div
      data-expected={expected || undefined}
      className={cn(
        "flex min-w-0 gap-m",
        stacked ? "flex-col items-stretch gap-s" : "items-center",
        className,
      )}
    >
      <div className="flex items-center gap-m">
        <ClockIcon
          className={cn(
            "size-4 shrink-0 transition-colors duration-200",
            expected ? "text-primary" : "text-muted-foreground",
          )}
          aria-hidden
        />
        <Label
          htmlFor={id}
          className={cn(
            "text-body-m font-medium transition-colors duration-200",
            expected && "text-primary",
          )}
        >
          {label}
        </Label>
      </div>
      <Select
        value={isEmpty ? null : value}
        onValueChange={(time: string | null) => {
          if (time) onSelect(time);
        }}
        disabled={isEmpty}
      >
        <SelectTrigger
          id={id}
          className={cn(
            "h-11 min-w-0 tabular-nums sm:h-9",
            "transition-[border-color,box-shadow] duration-200",
            stacked ? "w-full" : "w-28",
            expected && "border-primary ring-3 ring-primary/15",
          )}
        >
          <SelectValue placeholder="--:--">{isEmpty ? emptyMessage : value}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {slots.map((time) => (
            <SelectItem key={time} value={time} label={time}>
              {time}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
};
