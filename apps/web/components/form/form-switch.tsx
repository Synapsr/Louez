"use client";

import type { ReactNode } from "react";

import { useFieldContext } from "@/hooks/form/form-context";
import { Label, Switch } from "@louez/ui";

import { SettingsRow } from "@/components/dashboard/settings-section";

export function FormSwitch({
  label,
  description,
  className,
  disabled,
  icon,
  variant = "card",
  children,
}: {
  label?: string;
  description?: string;
  className?: string;
  disabled?: boolean;
  icon?: React.ReactNode;
  /**
   * `card`: a framed box of its own (forms outside the settings).
   * `row`: a SettingsRow, for a switch inside a SettingsSection.
   */
  variant?: "card" | "row";
  /** `row` only: content shown under the row (settings that depend on it). */
  children?: ReactNode;
}) {
  const field = useFieldContext<boolean>();

  const control = (
    <Switch
      className="shrink-0"
      id={field.name}
      checked={field.state.value}
      onCheckedChange={(checked) => field.handleChange(checked)}
      disabled={disabled}
    />
  );

  if (variant === "row") {
    return (
      <SettingsRow
        layout="inline"
        label={label}
        description={description}
        htmlFor={field.name}
        control={control}
        className={className}
      >
        {children}
      </SettingsRow>
    );
  }

  return (
    <div
      className={className ?? "flex flex-row items-center justify-between rounded-lg border p-4"}
    >
      {/* pe-4 rather than a gap on the row: callers replace the row classes. */}
      <div className="flex min-w-0 items-center gap-3 pe-4">
        {icon && <span className="text-muted-foreground shrink-0">{icon}</span>}
        <div className="space-y-0.5">
          {label && (
            <Label htmlFor={field.name} className="text-base">
              {label}
            </Label>
          )}
          {description && <p className="text-muted-foreground text-sm">{description}</p>}
        </div>
      </div>
      {control}
    </div>
  );
}
