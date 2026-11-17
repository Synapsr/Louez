import type { ReactNode } from "react";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
  Label,
} from "@louez/ui";
import { ChevronDownIcon } from "@louez/ui/icons";
import { cn } from "@louez/utils";

/**
 * The settings pages are built from two pieces only, so every page reads the
 * same way at every width:
 *
 * - `SettingsSection`: one card, an optional title, and its settings as rows
 *   split by hairlines. A setting never gets a box of its own inside the card
 *   (one level of frames, no "Russian dolls").
 * - `SettingsRow`: the text of a setting on the left, its control on the right.
 *   A switch always stays on the right; a field or a select moves under the
 *   text when the *card* is narrow. Layout follows the card's own width (a
 *   container query), not the screen's: beside the settings menu a 1280px
 *   screen leaves the card about 640px.
 */

type SettingsSectionProps = {
  /** Leave the title out when the card holds one setting: its row says it all. */
  title?: ReactNode;
  /** An id for the title, to name a control with aria-labelledby. */
  titleId?: string;
  description?: ReactNode;
  /** A compact action for the whole card (a button, a menu). */
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  contentClassName?: string;
  id?: string;
  /**
   * Folds the card under its title (an accordion): for pages that list
   * independent tools, so the reader scans the titles before opening one.
   * Needs a `title`.
   */
  collapsible?: boolean;
  defaultOpen?: boolean;
};

export const SettingsSection = ({
  title,
  titleId,
  description,
  action,
  children,
  className,
  contentClassName,
  id,
  collapsible = false,
  defaultOpen = false,
}: SettingsSectionProps) => {
  const hasHeader = Boolean(title || description || action);
  const contentClasses = cn(
    "divide-border/70 divide-y *:py-4 *:first:pt-0 *:last:pb-0",
    contentClassName,
  );

  if (collapsible && title) {
    return (
      <Card id={id} className={cn("@container/section min-w-0", className)}>
        <Collapsible defaultOpen={defaultOpen}>
          {/* Heading > button, the accessible accordion pattern: the button
              carries the open state, the heading keeps the page outline. */}
          <h3 id={titleId}>
            <CollapsibleTrigger className="group focus-visible:ring-ring/50 flex w-full items-start justify-between gap-4 rounded-2xl p-4 text-left outline-none focus-visible:ring-[3px] sm:p-6">
              <span className="min-w-0 space-y-1.5">
                <span className="block text-lg leading-none font-semibold">{title}</span>
                {description && (
                  <span className="text-muted-foreground block text-sm">{description}</span>
                )}
              </span>
              <ChevronDownIcon
                aria-hidden
                className="text-muted-foreground mt-0.5 size-5 shrink-0 transition-transform duration-200 group-data-panel-open:rotate-180"
              />
            </CollapsibleTrigger>
          </h3>
          {/* Kept in the page while folded, so the settings search can find a
              match inside and open the card (openFoldedSettingsSection). */}
          <CollapsiblePanel keepMounted>
            <CardContent className={cn("pt-0 sm:pt-0", contentClasses)}>{children}</CardContent>
          </CollapsiblePanel>
        </Collapsible>
      </Card>
    );
  }

  return (
    <Card id={id} className={cn("@container/section min-w-0", className)}>
      {hasHeader && (
        <CardHeader className="flex flex-col gap-3 @lg/section:flex-row @lg/section:items-start @lg/section:justify-between @lg/section:gap-6">
          <div className="min-w-0 space-y-1.5">
            {title && (
              <CardTitle id={titleId} render={<h3 />}>
                {title}
              </CardTitle>
            )}
            {description && <CardDescription>{description}</CardDescription>}
          </div>
          {action && <div className="flex shrink-0 flex-wrap items-center gap-2">{action}</div>}
        </CardHeader>
      )}
      <CardContent className={contentClasses}>{children}</CardContent>
    </Card>
  );
};

type SettingsRowProps = {
  label: ReactNode;
  description?: ReactNode;
  /** The control's id, so the label is tied to it. */
  htmlFor?: string;
  /** An id for the label, for controls named with aria-labelledby. */
  labelId?: string;
  control?: ReactNode;
  /**
   * - `inline`: text and control side by side at every width (a switch).
   * - `auto`: side by side in a wide card, the control under the text in a
   *   narrow one (a select, a short field).
   * - `stack`: the control always under the text, full width (choices, lists).
   */
  layout?: "inline" | "auto" | "stack";
  /** Content shown under the row, aligned with its text (a hint, sub-settings). */
  children?: ReactNode;
  className?: string;
};

export const SettingsRow = ({
  label,
  description,
  htmlFor,
  labelId,
  control,
  layout = "auto",
  children,
  className,
}: SettingsRowProps) => (
  <div className={cn("min-w-0", className)}>
    <div
      className={cn(
        "flex min-w-0",
        layout === "inline" && "items-center justify-between gap-4",
        layout === "auto" &&
          "flex-col gap-3 @md/section:flex-row @md/section:items-center @md/section:justify-between @md/section:gap-6",
        layout === "stack" && "flex-col gap-3",
      )}
    >
      <div className="min-w-0 space-y-0.5">
        {htmlFor ? (
          <Label id={labelId} htmlFor={htmlFor} className="text-[15px] leading-snug font-medium">
            {label}
          </Label>
        ) : (
          <p id={labelId} className="text-[15px] leading-snug font-medium">
            {label}
          </p>
        )}
        {description && (
          <p className="text-muted-foreground max-w-prose text-sm">{description}</p>
        )}
      </div>
      {control && (
        <div
          className={cn(
            "min-w-0",
            layout === "inline" && "shrink-0",
            layout === "auto" && "w-full @md/section:w-64 @md/section:shrink-0",
          )}
        >
          {control}
        </div>
      )}
    </div>
    {children && <div className="mt-3 space-y-3">{children}</div>}
  </div>
);
