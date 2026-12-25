import type { ReactNode } from "react";

import { Label } from "@louez/ui";

interface SettingsRowLabelProps {
  /** The control's id, so the label is tied to it. */
  htmlFor?: string;
  id?: string;
  /** Beside the label, never inside it: a button of its own. */
  help?: ReactNode;
  children: ReactNode;
}

/** The label of a `SettingsRow`, with its "?" beside it when it has one. */
export const SettingsRowLabel = ({ htmlFor, id, help, children }: SettingsRowLabelProps) => {
  const label = htmlFor ? (
    <Label id={id} htmlFor={htmlFor} className="text-body-m font-medium">
      {children}
    </Label>
  ) : (
    <p id={id} className="text-body-m font-medium">
      {children}
    </p>
  );
  if (!help) return label;
  return (
    <div className="flex min-w-0 items-center gap-xs">
      {label}
      {help}
    </div>
  );
};
