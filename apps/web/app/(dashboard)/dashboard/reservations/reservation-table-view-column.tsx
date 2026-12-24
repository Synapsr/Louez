"use client";

import type { KeyboardEvent, ReactNode } from "react";

import { PointerSensor } from "@dnd-kit/react";
import { useSortable } from "@dnd-kit/react/sortable";
import { GripVertical } from "lucide-react";

import type { ReservationListColumn } from "@louez/types";
import { cn } from "@louez/utils";

/**
 * A pointer (mouse, finger, pen) drags a column by its grip. The keyboard
 * moves it with ↑ / ↓ on the grip instead of dnd-kit's own keyboard drag,
 * so the new place is announced in the member's language.
 */
const COLUMN_SENSORS = [PointerSensor];

interface ReservationTableViewColumnProps {
  id: ReservationListColumn;
  /** Its place among the shown columns. */
  index: number;
  gripLabel: string;
  /** The hint the grip is described by. */
  gripHintId: string;
  onGripKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
  children: ReactNode;
}

/** A shown column's line: its grip, dragged or moved with ↑ / ↓, then its box. */
export const ReservationTableViewColumn = ({
  id,
  index,
  gripLabel,
  gripHintId,
  onGripKeyDown,
  children,
}: ReservationTableViewColumnProps) => {
  const { ref, handleRef, isDragging } = useSortable({
    id,
    index,
    sensors: COLUMN_SENSORS,
    transition: { duration: 160, easing: "cubic-bezier(0.25, 0.46, 0.45, 0.94)", idle: false },
  });

  return (
    <li
      ref={ref}
      data-column={id}
      className={cn(
        "group/line flex items-center gap-xxs corner-s",
        isDragging && "relative z-10 bg-card shadow-raised",
      )}
    >
      <button
        ref={handleRef}
        type="button"
        data-grip
        aria-label={gripLabel}
        // Ours, in the member's language: dnd-kit would describe it with its own
        // keyboard drag (the space bar), in English.
        aria-describedby={gripHintId}
        aria-keyshortcuts="ArrowUp ArrowDown"
        onKeyDown={onGripKeyDown}
        className={cn(
          "flex size-7 shrink-0 items-center justify-center corner-s",
          "cursor-grab touch-none text-muted-foreground/60 outline-none",
          "group-hover/line:text-muted-foreground hover:bg-well-hover hover:text-foreground",
          "focus-visible:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
          "active:cursor-grabbing",
        )}
      >
        <GripVertical aria-hidden="true" className="size-4" />
      </button>
      {children}
    </li>
  );
};
