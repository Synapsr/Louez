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
} from "@louez/ui";
import { List, ListItem } from "@louez/ui/components/list";
import { ChevronDownIcon } from "@louez/ui/icons";
import { cn } from "@louez/utils";

import { SettingsRowLabel } from "./settings-row-label";

/**
 * The settings pages are built from two pieces only, so every page reads the
 * same way at every width:
 *
 * - `SettingsSection`: one card, an optional title, and its settings as rows
 *   split by hairlines. A setting never gets a box of its own inside the card
 *   (one level of frames, no "Russian dolls"). Inside the settings themselves
 *   (`#settings-content`) the card loses its edge and padding, so the rows sit
 *   at the page's own left edge and keep their width. Elsewhere (the AI
 *   assistant pages) it stays a full card.
 * - `SettingsRow`: the text of a setting on the left, its control on the right.
 *   A switch always stays on the right; a field or a select moves under the
 *   text when the *card* is narrow. Layout follows the card's own width (a
 *   container query), not the screen's: beside the settings menu a 1280px
 *   screen leaves the card about 640px.
 */

// The settings' flat sections (see above): scoped to the settings column so
// the other pages built from these pieces keep their padding. The edge goes in
// app/globals.css (`[data-settings-section]`): the card's edge is an
// !important rule no utility outranks.
const FLAT_IN_SETTINGS = "in-[#settings-content]:[--card-padding:0px]";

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
  // The hairlines between rows come from List's `divided` recipe; the rows'
  // own rhythm stays here.
  const contentClasses = cn("*:py-xl *:first:pt-zero *:last:pb-zero", contentClassName);
  // The rows container is the card's panel (it keeps `card-panel`, which the
  // card's header and some pages read) drawn by List's `divided` recipe.
  const rowsList = <List variant="divided" render={<div />} />;

  if (collapsible && title) {
    return (
      <Card
        id={id}
        data-settings-section=""
        className={cn("@container/section min-w-0", FLAT_IN_SETTINGS, className)}
      >
        <Collapsible defaultOpen={defaultOpen}>
          {/* Heading > button, the accessible accordion pattern: the button
              carries the open state, the heading keeps the page outline. */}
          <h3 id={titleId}>
            <CollapsibleTrigger className="group focus-visible:ring-ring/50 flex w-full items-start justify-between gap-xl corner-xl p-xl text-left outline-none focus-visible:ring-[3px] sm:p-xxl in-[#settings-content]:px-zero in-[#settings-content]:py-xl sm:in-[#settings-content]:px-zero sm:in-[#settings-content]:py-xxl in-[#settings-content]:data-panel-open:pb-l sm:in-[#settings-content]:data-panel-open:pb-l">
              <span className="min-w-0 space-y-s">
                <span className="block text-body-l leading-none font-heavy">{title}</span>
                {description && (
                  <span className="text-muted-foreground block text-body-m">{description}</span>
                )}
              </span>
              <ChevronDownIcon
                aria-hidden
                className="text-muted-foreground mt-xxs size-5 shrink-0 transition-transform duration-200 group-data-panel-open:rotate-180"
              />
            </CollapsibleTrigger>
          </h3>
          {/* Kept in the page while folded, so the settings search can find a
              match inside and open the card (openFoldedSettingsSection). */}
          <CollapsiblePanel keepMounted>
            <CardContent render={rowsList} className={cn("pt-zero sm:pt-zero", contentClasses)}>
              {children}
            </CardContent>
          </CollapsiblePanel>
        </Collapsible>
      </Card>
    );
  }

  return (
    <Card
      id={id}
      data-settings-section=""
      className={cn(
        "@container/section min-w-0",
        FLAT_IN_SETTINGS,
        "in-[#settings-content]:pt-xl sm:in-[#settings-content]:pt-xxl",
        className,
      )}
    >
      {hasHeader && (
        <CardHeader className="flex flex-col gap-l @lg/section:flex-row @lg/section:items-start @lg/section:justify-between @lg/section:gap-xxl">
          <div className="min-w-0 space-y-s">
            {title && (
              <CardTitle id={titleId} render={<h3 />}>
                {title}
              </CardTitle>
            )}
            {description && <CardDescription>{description}</CardDescription>}
          </div>
          {action && <div className="flex shrink-0 flex-wrap items-center gap-m">{action}</div>}
        </CardHeader>
      )}
      <CardContent render={rowsList} className={contentClasses}>
        {children}
      </CardContent>
    </Card>
  );
};

type SettingsRowProps = {
  label: ReactNode;
  /** A `HelpPopover` beside the label: a button of its own, kept out of the `<label>`. */
  help?: ReactNode;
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
  /** With `auto`, more room for a control whose value is long (a time zone). */
  wideControl?: boolean;
  /** Content shown under the row, aligned with its text (a hint, sub-settings). */
  children?: ReactNode;
  className?: string;
};

export const SettingsRow = ({
  label,
  help,
  description,
  htmlFor,
  labelId,
  control,
  layout = "auto",
  wideControl = false,
  children,
  className,
}: SettingsRowProps) => (
  // A list item for the design system, laid out as before: a block holding
  // the row, then what sits under it.
  <ListItem density="none" render={<div />} className={cn("block min-w-0", className)}>
    <div
      className={cn(
        "flex min-w-0",
        layout === "inline" && "items-center justify-between gap-xl",
        layout === "auto" &&
          "flex-col gap-l @md/section:flex-row @md/section:items-center @md/section:justify-between @md/section:gap-xxl",
        layout === "stack" && "flex-col gap-l",
      )}
    >
      <div className="min-w-0 space-y-xxs">
        <SettingsRowLabel htmlFor={htmlFor} id={labelId} help={help}>
          {label}
        </SettingsRowLabel>
        {description && (
          <p className="text-muted-foreground max-w-prose text-body-m">{description}</p>
        )}
      </div>
      {control && (
        <div
          className={cn(
            "min-w-0",
            layout === "inline" && "shrink-0",
            layout === "auto" && "w-full @md/section:w-64 @md/section:shrink-0",
            layout === "auto" && wideControl && "@lg/section:w-80",
          )}
        >
          {control}
        </div>
      )}
    </div>
    {children && <div className="mt-l space-y-l">{children}</div>}
  </ListItem>
);
