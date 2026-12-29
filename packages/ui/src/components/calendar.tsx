"use client";

import * as React from "react";

import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { type DayButton, DayPicker, getDefaultClassNames } from "react-day-picker";

import { cn } from "@louez/utils";

import { Button, buttonVariants } from "./button";
import { CalendarWeeks } from "./calendar-weeks";

/**
 * Cell density.
 *
 * - `default`: 32 px cells — popovers and inline pickers.
 * - `comfortable`: 44 px everywhere — bottom sheets and range pickers.
 * - `compact`: 28 px — embedded widgets in a narrow iframe. Replaces the
 *   `.rdp-*` overrides those consumers used to carry.
 *
 * `touchTarget` bumps `default` cells to 44 px on a coarse pointer (WCAG
 * 2.5.8 / audit M1). It is opt-in: the pickers that still size their cells
 * with their own `[--cell-size:*]` keep their layout on tablets and phones,
 * and a mobile sheet uses `density="comfortable"` instead.
 *
 * The sizes live in `globals.css` (`[data-slot=calendar][data-density=…]`,
 * `@layer components`), not as utilities here: a consumer that still sets
 * its own `[--cell-size:*]` through `className` lands in the utilities layer
 * and wins in every density, touch bump included.
 */
type CalendarDensity = "compact" | "default" | "comfortable";

type CalendarProps = React.ComponentProps<typeof DayPicker> & {
  buttonVariant?: React.ComponentProps<typeof Button>["variant"];
  density?: CalendarDensity;
  /** 44 px cells on a coarse pointer. Only affects `density="default"`. */
  touchTarget?: boolean;
  /**
   * Stretch the grid to its container while rows stay `--cell-size` tall —
   * phone sheets and wide popovers, where square cells would make a month as
   * tall as it is wide. The day marks stay `--cell-size` squares centred in
   * their column, so a selected day or today is still a disc, and the range
   * wash runs between the discs.
   */
  fill?: boolean;
  /**
   * Hears a disabled day's tap, click, Enter or Space, so the caller can say
   * why it cannot be picked. The day is still never picked nor the Tab stop,
   * but it answers: its button is `aria-disabled` rather than natively
   * disabled, which would swallow every one of those, and the arrow keys land
   * on it. `disabled` then becomes a modifier, which `excludeDisabled` does
   * not see. Without this, a disabled day stays inert.
   */
  onDisabledDayClick?: (day: Date) => void;
};

/** The calendar's `onDisabledDayClick`, for its day buttons. */
const DisabledDayClickContext = React.createContext<((day: Date) => void) | undefined>(undefined);

const Calendar = ({
  className,
  classNames,
  showOutsideDays = true,
  captionLayout = "label",
  buttonVariant = "ghost",
  density = "default",
  touchTarget = false,
  fill = false,
  onDisabledDayClick,
  disabled,
  modifiers,
  formatters,
  components,
  ...props
}: CalendarProps) => {
  const defaultClassNames = getDefaultClassNames();
  const isCompact = density === "compact";
  // The picker's arrow keys skip what `disabled` matches, and only that: a
  // day it may explain is disabled as a modifier instead, which still keeps
  // it from being picked, styled and the Tab stop.
  const disabledDays = onDisabledDayClick
    ? { modifiers: disabled === undefined ? modifiers : { ...modifiers, disabled } }
    : { disabled, modifiers };

  const picker = (
    <DayPicker
      showOutsideDays={showOutsideDays}
      className={cn(
        "group/calendar p-l [[data-slot=card-content]_&]:bg-transparent [[data-slot=popover-content]_&]:bg-transparent",
        // The space between two weeks, which their days share as hit area.
        isCompact
          ? "[--week-gap:--spacing(0.5)]"
          : fill
            ? "[--week-gap:var(--space-xs)]"
            : "[--week-gap:--spacing(2)]",
        isCompact && "text-body-s",
        fill && "w-full",
        String.raw`rtl:**:[.rdp-button\_next>svg]:rotate-180`,
        String.raw`rtl:**:[.rdp-button\_previous>svg]:rotate-180`,
        className,
      )}
      captionLayout={captionLayout}
      formatters={{
        formatMonthDropdown: (date) => date.toLocaleString("default", { month: "short" }),
        ...formatters,
      }}
      classNames={{
        root: cn(fill ? "w-full" : "w-fit", defaultClassNames.root),
        months: cn("relative flex flex-col gap-4 md:flex-row", defaultClassNames.months),
        month: cn("flex w-full flex-col", fill ? "gap-m" : "gap-4", defaultClassNames.month),
        nav: cn(
          "absolute inset-x-0 top-0 flex w-full items-center justify-between gap-1",
          defaultClassNames.nav,
        ),
        button_previous: cn(
          buttonVariants({ variant: buttonVariant }),
          "size-(--cell-size) p-0 select-none aria-disabled:opacity-50",
          defaultClassNames.button_previous,
        ),
        button_next: cn(
          buttonVariants({ variant: buttonVariant }),
          "size-(--cell-size) p-0 select-none aria-disabled:opacity-50",
          defaultClassNames.button_next,
        ),
        month_caption: cn(
          "flex h-(--cell-size) w-full items-center justify-center px-(--cell-size)",
          defaultClassNames.month_caption,
        ),
        dropdowns: cn(
          "flex h-(--cell-size) w-full items-center justify-center gap-1.5 text-sm font-medium",
          isCompact && "text-xs",
          defaultClassNames.dropdowns,
        ),
        dropdown_root: cn(
          "has-focus:border-ring border-input has-focus:ring-ring/50 relative rounded-md border  has-focus:ring-[3px]",
          defaultClassNames.dropdown_root,
        ),
        dropdown: cn("bg-card absolute inset-0 opacity-0", defaultClassNames.dropdown),
        caption_label: cn(
          "font-medium select-none",
          captionLayout === "label"
            ? isCompact
              ? "text-xs"
              : "text-sm"
            : "[&>svg]:text-muted-foreground flex h-8 items-center gap-1 rounded-md pr-1 pl-2 text-sm [&>svg]:size-3.5",
          defaultClassNames.caption_label,
        ),
        table: "w-full border-collapse",
        weekdays: cn("flex", defaultClassNames.weekdays),
        weekday: cn(
          "text-muted-foreground flex-1 rounded-md font-normal select-none",
          isCompact ? "text-[0.65rem]" : "text-[0.8rem]",
          defaultClassNames.weekday,
        ),
        week: cn("mt-(--week-gap) flex w-full", defaultClassNames.week),
        week_number_header: cn("w-(--cell-size) select-none", defaultClassNames.week_number_header),
        week_number: cn(
          "text-muted-foreground text-[0.8rem] select-none",
          defaultClassNames.week_number,
        ),
        day: cn(
          "group/day relative p-0 text-center select-none",
          fill
            ? "flex h-(--cell-size) w-full justify-center"
            : cn(
                "aspect-square h-full w-full [&:last-child[data-selected=true]_button]:rounded-r-md",
                props.showWeekNumber
                  ? "[&:nth-child(2)[data-selected=true]_button]:rounded-l-md"
                  : "[&:first-child[data-selected=true]_button]:rounded-l-md",
              ),
          defaultClassNames.day,
        ),
        // Back office (see Formes in globals.css): the range is an Outremer
        // wash whose ends round off under the chosen discs; today is a figure,
        // not a fill.
        // In a stretched grid the column is wider than the disc: the wash
        // starts or ends at the disc's centre, and a one-day range has none.
        range_start: cn(
          fill
            ? cn(
                "to-accent in-[.theme-lagon]:to-muted bg-linear-to-r from-transparent from-50% to-50%",
                String.raw`[&.rdp-range\_end]:bg-none`,
              )
            : "bg-accent rounded-l-md in-[.theme-lagon]:bg-muted in-[.theme-lagon]:rounded-l-full",
          defaultClassNames.range_start,
        ),
        range_middle: cn(
          "rounded-none",
          fill && "bg-accent in-[.theme-lagon]:bg-muted",
          defaultClassNames.range_middle,
        ),
        range_end: cn(
          fill
            ? cn(
                "to-accent in-[.theme-lagon]:to-muted bg-linear-to-l from-transparent from-50% to-50%",
                String.raw`[&.rdp-range\_start]:bg-none`,
              )
            : "bg-accent rounded-r-md in-[.theme-lagon]:bg-muted in-[.theme-lagon]:rounded-r-full",
          defaultClassNames.range_end,
        ),
        today: cn(
          "text-foreground",
          fill
            ? "not-in-[.theme-lagon]:[&:not([data-selected=true])>button]:bg-accent"
            : "bg-accent rounded-md data-[selected=true]:rounded-none in-[.theme-lagon]:bg-transparent",
          defaultClassNames.today,
        ),
        outside: cn(
          "text-muted-foreground aria-selected:text-muted-foreground",
          defaultClassNames.outside,
        ),
        disabled: cn("text-muted-foreground opacity-50", defaultClassNames.disabled),
        hidden: cn("invisible", defaultClassNames.hidden),
        ...classNames,
      }}
      components={{
        Root: ({ className, rootRef, ...props }) => {
          return (
            <div
              data-slot="calendar"
              data-density={density}
              data-touch-target={touchTarget ? "true" : undefined}
              data-fill={fill ? "true" : undefined}
              ref={rootRef}
              className={cn(className)}
              {...props}
            />
          );
        },
        Chevron: ({ className, orientation, ...props }) => {
          if (orientation === "left") {
            return <ChevronLeftIcon className={cn("size-4", className)} {...props} />;
          }

          if (orientation === "right") {
            return <ChevronRightIcon className={cn("size-4", className)} {...props} />;
          }

          return <ChevronDownIcon className={cn("size-4", className)} {...props} />;
        },
        DayButton: CalendarDayButton,
        Weeks: CalendarWeeks,
        WeekNumber: ({ children, ...props }) => {
          return (
            <td {...props}>
              <div className="flex size-(--cell-size) items-center justify-center text-center">
                {children}
              </div>
            </td>
          );
        },
        ...components,
      }}
      {...disabledDays}
      {...props}
    />
  );

  return (
    <DisabledDayClickContext.Provider value={onDisabledDayClick}>
      {picker}
    </DisabledDayClickContext.Provider>
  );
};

const CalendarDayButton = ({
  className,
  day,
  modifiers,
  ...props
}: React.ComponentProps<typeof DayButton>) => {
  // react-day-picker's own marker class (`rdp-day`), not a style of ours.
  const { day: dayDefaultClassName } = getDefaultClassNames();
  const onDisabledDayClick = React.useContext(DisabledDayClickContext);
  const explainDisabled = modifiers.disabled ? onDisabledDayClick : undefined;

  const ref = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => {
    if (modifiers.focused) ref.current?.focus();
  }, [modifiers.focused]);

  return (
    <Button
      ref={ref}
      variant="ghost"
      size="icon"
      data-day={day.date.toLocaleDateString()}
      data-selected-single={
        modifiers.selected &&
        !modifiers.range_start &&
        !modifiers.range_end &&
        !modifiers.range_middle
      }
      data-range-start={modifiers.range_start}
      data-range-end={modifiers.range_end}
      data-range-middle={modifiers.range_middle}
      className={cn(
        "flex aspect-square size-auto w-full min-w-(--cell-size) flex-col gap-xs",
        // A square hit area under the rounded mark (a pseudo-element answers for
        // its button): the corners, the border, and half the space to the weeks
        // above and below. `CalendarWeeks` answers for what is left.
        "before:absolute before:-inset-x-(--border-s) before:-inset-y-[calc(var(--week-gap)/2+var(--border-s))]",
        // Back office: no border to cover, and a neighbour must keep its edge.
        "in-[.theme-lagon]:before:inset-x-0 in-[.theme-lagon]:before:-inset-y-[calc(var(--week-gap)/2)]",
        // Stretched grid: the mark keeps the cell's square, centred.
        "in-data-[fill=true]:size-(--cell-size) in-data-[fill=true]:min-w-0",
        "leading-none font-regular",
        "data-[selected-single=true]:bg-primary data-[selected-single=true]:text-primary-foreground",
        "data-[range-middle=true]:bg-accent data-[range-middle=true]:text-foreground",
        "in-[.theme-lagon]:data-[range-middle=true]:bg-muted in-[.theme-lagon]:data-[range-middle=true]:text-foreground",
        "data-[range-start=true]:bg-primary data-[range-start=true]:text-primary-foreground",
        "data-[range-end=true]:bg-primary data-[range-end=true]:text-primary-foreground",
        "group-data-[focused=true]/day:border-ring group-data-[focused=true]/day:ring-ring/50",
        "dark:hover:text-foreground",
        "group-data-[focused=true]/day:relative group-data-[focused=true]/day:z-10 group-data-[focused=true]/day:ring-[3px]",
        "data-[range-end=true]:corner-s data-[range-end=true]:corner-r-s",
        "data-[range-middle=true]:corner-zero",
        "data-[range-start=true]:corner-s data-[range-start=true]:corner-l-s",
        "[&>span]:text-body-s [&>span]:opacity-70",
        // 44 px cells carry the body size so the digit does not float.
        "in-data-[density=comfortable]:text-body-m pointer-coarse:in-data-[touch-target=true]:text-body-m",
        // A disabled day that explains itself keeps its pointer, so a click on
        // its edge is never a neighbour's, but looks no more bookable than a
        // natively disabled one: no hand, no hover wash, no press.
        explainDisabled &&
          cn(
            "cursor-default hover:bg-transparent hover:text-inherit dark:hover:bg-transparent dark:hover:text-inherit",
            "in-[.theme-lagon]:hover:bg-transparent in-[.theme-lagon]:active:bg-transparent",
            "motion-safe:active:not-aria-[haspopup]:scale-100",
          ),
        dayDefaultClassName,
        className,
      )}
      {...props}
      {...(explainDisabled && {
        disabled: false,
        "aria-disabled": true,
        // Never the picker's own handler, which selects: the day takes the
        // focus (Safari gives none on a click) and says why it is refused.
        onClick: (event: React.MouseEvent<HTMLButtonElement>) => {
          event.preventDefault();
          event.stopPropagation();
          event.currentTarget.focus();
          explainDisabled(day.date);
        },
      })}
    />
  );
};

export { Calendar, CalendarDayButton, type CalendarDensity, type CalendarProps };
