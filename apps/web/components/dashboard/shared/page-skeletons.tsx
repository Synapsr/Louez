import type { ReactNode } from "react";

import {
  Card,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@louez/ui";
import {
  DescriptionDetails,
  DescriptionItem,
  DescriptionList,
  DescriptionTerm,
} from "@louez/ui/components/description-list";
import { PageHeader, PageHeaderContent } from "@louez/ui/components/page-header";
import { cn } from "@louez/utils";

import { SettingsRow, SettingsSection } from "@/components/dashboard/settings-section";
import { GroupedListRow } from "@/components/dashboard/shared/grouped-list-row";
import { GroupedListSection } from "@/components/dashboard/shared/grouped-list-section";
import {
  LIST_CONTROL,
  LIST_TABLE_FRAME,
  ListToolbar,
} from "@/components/dashboard/shared/list-toolbar";

/**
 * The few pieces every loading screen of the back office is built from, each
 * laid out by the same parts (and so the same heights and gaps) as what it
 * stands in for, so nothing moves when the data arrives:
 *
 * - the page's head: `PageHeaderSkeleton` (@louez/ui/components/page-header);
 * - tabs: `TabsSkeleton` (underlined, above a list), `SegmentedTabsSkeleton`
 *   (in their well: a view switch, a record's tabs);
 * - a strip of figures: `FiguresSkeleton`;
 * - the bar above a list: `ListToolbarSkeleton`;
 * - a list: `DataTableSkeleton` on a computer, `ListCardsSkeleton` on a phone
 *   (`ListSkeleton` puts the two together, switched where the list switches);
 * - a page of settings: `SettingsPageSkeleton`, built of `SettingsSectionSkeleton`s;
 * - a group of an iOS-style list (the Menu): `GroupedListSectionSkeleton`.
 *
 * A loading screen composes them in its page's own layout; anything a page has
 * alone (a calendar, a chart) stays in its own file.
 */

const range = (count: number) => Array.from({ length: count }, (_, index) => index);

/**
 * Underlined tabs (`TabsList variant="underline"`): the list's 4 px padding,
 * then tabs 36 px high, 32 px from `sm`. Each width is a tab's.
 */
export const TabsSkeleton = ({
  widths = ["w-20", "w-24", "w-20", "w-24"],
  className,
}: {
  widths?: readonly string[];
  className?: string;
}) => (
  <div className={cn("flex items-center gap-x-xxs overflow-hidden py-xs", className)}>
    {widths.map((width, index) => (
      <div
        key={index}
        className="flex h-9 shrink-0 items-center px-[calc(var(--spacing)*2.5)] sm:h-8"
      >
        <Skeleton className={cn("h-4", width)} />
      </div>
    ))}
  </div>
);

/**
 * Tabs in their well (`TabsList`, default variant): a view switch, a record's
 * tabs. The well is one block: tabs of 36 px (32 px from `sm`) in 4 px of
 * padding, so 44 px high and 40 px from `sm`, as wide as `className` says.
 */
export const SegmentedTabsSkeleton = ({ className }: { className: string }) => (
  <Skeleton className={cn("h-11 shrink-0 corner-m sm:h-10", className)} />
);

/**
 * A strip of figures (`DescriptionList layout="grid"`): a label, the figure,
 * a line of detail, and a little chart at its end when `chart`. `className`
 * and `itemClassName` take the real list's grid and cells.
 */
export const FiguresSkeleton = ({
  count = 4,
  chart = false,
  detailLines = 1,
  className,
  itemClassName,
  detailsClassName = "flex items-end justify-between gap-l",
}: {
  count?: number;
  chart?: boolean;
  /** Lines of detail under the figure: a trend over its caption takes two. */
  detailLines?: number;
  className?: string;
  itemClassName?: string;
  /** How the figure and its chart sit together (the real `DescriptionDetails`). */
  detailsClassName?: string;
}) => (
  <DescriptionList layout="grid" className={className}>
    {range(count).map((index) => (
      <DescriptionItem key={index} className={cn("min-w-0", itemClassName)}>
        <DescriptionTerm className="flex h-5 items-center">
          <Skeleton className="h-3.5 w-20" />
        </DescriptionTerm>
        <DescriptionDetails className={detailsClassName}>
          <span className="flex min-w-0 flex-col gap-xxs">
            <span className="flex h-7 items-center">
              <Skeleton as="span" className="h-6 w-20" />
            </span>
            {range(detailLines).map((line) => (
              <span key={line} className="flex h-5 items-center">
                <Skeleton as="span" className={cn("h-3.5", line === 0 ? "w-28" : "w-20")} />
              </span>
            ))}
          </span>
          {chart && <Skeleton as="span" className="h-[30px] w-[84px]" />}
        </DescriptionDetails>
      </DescriptionItem>
    ))}
  </DescriptionList>
);

/**
 * The bar above a list (`ListToolbar`): its controls at the bar's one height,
 * 44 px on a phone and 36 px from `sm`. `controls` and `end` hold one width
 * class per control; `w-full` (or `max-sm:basis-full`) on a phone, as the
 * real controls do.
 */
export const ListToolbarSkeleton = ({
  controls,
  end,
  className,
}: {
  controls: readonly string[];
  end?: readonly string[];
  className?: string;
}) => (
  <ListToolbar
    className={className}
    end={
      end && end.length > 0 ? (
        <>
          {end.map((width, index) => (
            <Skeleton key={index} className={cn(LIST_CONTROL, width)} />
          ))}
        </>
      ) : undefined
    }
  >
    {controls.map((width, index) => (
      <Skeleton key={index} className={cn(LIST_CONTROL, width)} />
    ))}
  </ListToolbar>
);

/** What a cell of the list holds, drawn at its real size. */
type SkeletonCell =
  /** A product photo, 44 px high, 4:3 */
  | "thumb"
  /** A person's initials or photo, 32 px round */
  | "avatar"
  /** A name or a short value on one line */
  | "text"
  /** A name over a line of detail */
  | "lines"
  /** A status pill */
  | "badge"
  /** A figure, aligned as its column */
  | "number"
  /** The row's « … » menu */
  | "menu"
  /** Nothing drawn: a column whose content is too varied to promise */
  | "empty";

export interface SkeletonColumn {
  cell: SkeletonCell;
  /** Draws the column's label in the head. Default: true, except for photos, avatars and menus. */
  head?: boolean;
  align?: "start" | "center" | "end";
  /** On both the head and the cells: the column's width, or when it hides. */
  className?: string;
  /** The width of the text line(s), when the default does not fit the column. */
  width?: string;
}

const alignClass = (align: SkeletonColumn["align"]) =>
  align === "end" ? "ms-auto" : align === "center" ? "mx-auto" : undefined;

const CellSkeleton = ({ column, row }: { column: SkeletonColumn; row: number }) => {
  // A little variety between rows, so the list reads as a list.
  const varied = ["w-40", "w-32", "w-48", "w-36"][row % 4];
  const align = alignClass(column.align);
  switch (column.cell) {
    case "thumb":
      return <Skeleton className="aspect-4/3 h-11 corner-s" />;
    case "avatar":
      return <Skeleton className="size-8 corner-full" />;
    case "lines":
      return (
        <div className="space-y-s">
          <Skeleton className={cn("h-4 max-w-full", column.width ?? varied)} />
          <Skeleton className="h-3.5 w-24 max-w-full" />
        </div>
      );
    case "badge":
      return <Skeleton className={cn("h-6 w-20 corner-full", align)} />;
    case "number":
      return <Skeleton className={cn("h-4", column.width ?? "w-14", align)} />;
    case "menu":
      return <Skeleton className="ms-auto size-8" />;
    case "empty":
      return null;
    case "text":
      return <Skeleton className={cn("h-4 max-w-full", column.width ?? varied, align)} />;
  }
};

/**
 * A list's table while it loads: the frame, the head and the cells of the
 * real one (`LIST_TABLE_FRAME`, `Table`), so the rows keep their height and
 * the columns their place.
 */
export const DataTableSkeleton = ({
  columns,
  rows = 8,
  className,
}: {
  columns: readonly SkeletonColumn[];
  rows?: number;
  className?: string;
}) => (
  <div className={cn(LIST_TABLE_FRAME, className)}>
    <Table>
      <TableHeader>
        <TableRow>
          {columns.map((column, index) => {
            const drawsHead =
              column.head ?? !["thumb", "avatar", "menu", "empty"].includes(column.cell);
            return (
              <TableHead key={index} className={column.className}>
                {drawsHead && <Skeleton className={cn("h-3.5 w-16", alignClass(column.align))} />}
              </TableHead>
            );
          })}
        </TableRow>
      </TableHeader>
      <TableBody>
        {range(rows).map((row) => (
          <TableRow key={row} className="hover:bg-transparent">
            {columns.map((column, index) => (
              <TableCell key={index} className={column.className}>
                <CellSkeleton column={column} row={row} />
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  </div>
);

/**
 * A list on a phone while it loads: one card of rows, hairlines between
 * them, as the lists' own mobile cards (a photo or an avatar, two lines, a
 * value or a menu at the end).
 */
export const ListCardsSkeleton = ({
  rows = 6,
  leading,
  trailing,
  className,
}: {
  rows?: number;
  leading?: "thumb" | "avatar";
  trailing?: "menu" | "value";
  className?: string;
}) => (
  <Card className={cn("divide-y overflow-hidden", className)}>
    {range(rows).map((row) => (
      <div key={row} className="flex items-center gap-l p-l">
        {leading === "thumb" && <Skeleton className="size-12 shrink-0 corner-m" />}
        {leading === "avatar" && <Skeleton className="size-9 shrink-0 corner-full" />}
        {/* Two lines of 24 px, as a name over its detail line (a pill fits it) */}
        <div className="min-w-0 flex-1 space-y-xs">
          <div className="flex h-6 items-center">
            <Skeleton className={cn("h-4 max-w-full", ["w-44", "w-36", "w-52"][row % 3])} />
          </div>
          <div className="flex h-6 items-center">
            <Skeleton className="h-3.5 w-32 max-w-full" />
          </div>
        </div>
        {trailing === "menu" && <Skeleton className="size-11 shrink-0" />}
        {trailing === "value" && <Skeleton className="h-4 w-14 shrink-0" />}
      </div>
    ))}
  </Card>
);

/**
 * A list as the back office shows it: the table where it fits, the cards
 * otherwise. Pass the visibility classes the real list switches with (its
 * container query or breakpoint), e.g. `hidden @[53rem]/products:block` and
 * `@[53rem]/products:hidden`, inside the same `@container`.
 */
export const ListSkeleton = ({
  table,
  cards,
  tableClassName,
  cardsClassName,
}: {
  table: ReactNode;
  cards: ReactNode;
  tableClassName: string;
  cardsClassName: string;
}) => (
  <div aria-busy="true">
    <div className={tableClassName}>{table}</div>
    <div className={cardsClassName}>{cards}</div>
  </div>
);

/**
 * A section of settings while it loads, drawn with the real `SettingsSection`
 * and `SettingsRow` (flat inside the settings, a card elsewhere): its title
 * if it has one, then rows of a label over its line of help and the control
 * beside it, or under it in a narrow card. `controls` holds one width class
 * per row (`w-11` for a switch, `w-full` for a control laid under its text).
 */
export const SettingsSectionSkeleton = ({
  title = true,
  controls = ["w-full", "w-full", "w-11"],
  className,
}: {
  title?: boolean;
  controls?: readonly string[];
  className?: string;
}) => (
  <SettingsSection
    className={className}
    title={title ? <Skeleton as="span" className="h-5 w-40" /> : undefined}
  >
    {controls.map((width, row) => (
      <SettingsRow
        key={row}
        layout={width === "w-11" ? "inline" : "auto"}
        label={<Skeleton as="span" className={cn("h-4", ["w-32", "w-40", "w-28"][row % 3])} />}
        description={<Skeleton as="span" className="mt-s h-3.5 w-full max-w-md" />}
        control={
          <Skeleton className={cn(width === "w-11" ? "h-6 w-11 corner-full" : "h-9", width)} />
        }
      />
    ))}
  </SettingsSection>
);

/**
 * A page built on `SettingsPageShell` while it loads (every settings page,
 * and the account, subscription and AI pages that reuse it): its centred
 * column, the section-size title over its description, then its sections.
 * `sections` holds each section's controls (see `SettingsSectionSkeleton`).
 */
export const SettingsPageSkeleton = ({
  sections = [
    ["w-full", "w-full", "w-11"],
    ["w-11", "w-full"],
  ],
  width = "default",
}: {
  sections?: readonly (readonly string[])[];
  width?: "default" | "wide";
}) => (
  <div
    aria-busy="true"
    className={cn(
      "mx-auto w-full min-w-0 space-y-xl sm:space-y-xxl",
      width === "wide" ? "max-w-5xl" : "max-w-4xl",
    )}
  >
    <PageHeader>
      <PageHeaderContent>
        <Skeleton className="h-6 w-40 sm:h-7 lg:h-8" />
        <Skeleton className="h-4 w-80 max-w-full sm:h-5" />
      </PageHeaderContent>
    </PageHeader>
    {sections.map((controls, index) => (
      <SettingsSectionSkeleton key={index} title={index > 0} controls={controls} />
    ))}
  </div>
);

/**
 * A group of an iOS-style list while it loads, drawn with the real
 * `GroupedListSection` and `GroupedListRow`: its heading if it has one, then
 * rows of an icon and a label, or a tile and two lines (`twoLines`: a store,
 * an account).
 */
export const GroupedListSectionSkeleton = ({
  title = true,
  rows = 3,
  twoLines = false,
}: {
  title?: boolean;
  rows?: number;
  twoLines?: boolean;
}) => (
  <GroupedListSection title={title ? <Skeleton as="span" className="h-4 w-28" /> : undefined}>
    {range(rows).map((row) => (
      <GroupedListRow
        key={row}
        interactive={false}
        leading={
          <Skeleton
            className={cn(
              "shrink-0",
              twoLines ? "size-[calc(var(--line-m)+var(--line-s))] corner-m" : "size-5 corner-s",
            )}
          />
        }
      >
        <span className="flex min-w-0 flex-col gap-xs">
          <Skeleton as="span" className={cn("h-4", ["w-32", "w-40", "w-28"][row % 3])} />
          {twoLines && <Skeleton as="span" className="h-3.5 w-24" />}
        </span>
      </GroupedListRow>
    ))}
  </GroupedListSection>
);
