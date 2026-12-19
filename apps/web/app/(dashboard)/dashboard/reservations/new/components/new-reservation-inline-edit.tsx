"use client";

import type { ReactNode } from "react";

interface NewReservationInlineEditProps {
  /** Called once the edit is over: Enter, Escape, or focus leaving the row. */
  onClose: () => void;
  className?: string;
  children: ReactNode;
}

/**
 * An amount edited in its own row of the summary, without a dialog. The
 * field inside commits on Enter and on blur (`InputPrice`); this wrapper
 * closes the row then, and on Escape. Focus moving between the row's own
 * controls (a € / % toggle) keeps it open.
 */
export const NewReservationInlineEdit = ({
  onClose,
  className,
  children,
}: NewReservationInlineEditProps) => (
  // oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- delegates the field's own keys
  <div
    className={className}
    onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) onClose();
    }}
    onKeyDown={(event) => {
      if (event.key === "Enter" || event.key === "Escape") onClose();
    }}
  >
    {children}
  </div>
);
