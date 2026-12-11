"use client";

import { Tabs as TabsPrimitive } from "@base-ui/react/tabs";

import { cn } from "@louez/utils";

type TabsVariant = "default" | "underline";

function Tabs({ className, ...props }: TabsPrimitive.Root.Props) {
  return (
    <TabsPrimitive.Root
      className={cn(
        "flex flex-col gap-m data-[orientation=vertical]:flex-row",
        className,
      )}
      data-slot="tabs"
      {...props}
    />
  );
}

function TabsList({
  variant = "default",
  className,
  children,
  ...props
}: TabsPrimitive.List.Props & {
  variant?: TabsVariant;
}) {
  return (
    <TabsPrimitive.List
      className={cn(
        "relative z-0 flex w-fit items-center justify-center gap-x-xxs text-muted-foreground",
        "data-[orientation=vertical]:flex-col",
        variant === "default"
          ? "corner-m bg-muted p-xxs"
          : "data-[orientation=vertical]:px-xs data-[orientation=horizontal]:py-xs",
        "group/tabs-list",
        className,
      )}
      data-slot="tabs-list"
      data-variant={variant}
      {...props}
    >
      {children}
      <TabsPrimitive.Indicator
        className={cn(
          "absolute left-0 h-(--active-tab-height) w-(--active-tab-width) translate-x-(--active-tab-left) transition-[width,translate] duration-200 ease-in-out",
          variant === "underline"
            ? "-translate-y-(--active-tab-bottom) bottom-0 data-[orientation=vertical]:-translate-x-px z-10 corner-full bg-primary data-[orientation=horizontal]:h-0.5 data-[orientation=vertical]:w-0.5 data-[orientation=horizontal]:translate-y-px"
            : // The pill is placed from the top: measured from the bottom, it
              // counted the underline hover line every tab carries (5px below
              // it) and sat 2px too high in its well.
              "top-0 translate-y-(--active-tab-top) -z-1 corner-s bg-background shadow-hairline dark:bg-input",
        )}
        data-slot="tab-indicator"
      />
    </TabsPrimitive.List>
  );
}

// Underlined tabs keep one visual language: no fill on hover (a floating
// pill clashed with the line), the text darkens and a faint line previews
// where the active line will land (not on the active tab: it thickened the
// blue line from under it). The `after` line sits exactly on the
// indicator: the list's 4px padding, then the 1px the indicator overlaps
// the border under it.
const UNDERLINE_HOVER =
  "after:pointer-events-none after:absolute after:inset-x-0 after:-bottom-[5px] after:h-0.5 after:corner-full after:transition-colors after:duration-150 group-data-[variant=underline]/tabs-list:data-[orientation=horizontal]:not-data-active:hover:after:bg-muted-foreground/25";

function TabsTab({ className, ...props }: TabsPrimitive.Tab.Props) {
  return (
    <TabsPrimitive.Tab
      className={cn(
        UNDERLINE_HOVER,
        "relative flex h-9 shrink-0 grow items-center justify-center gap-s",
        "corner-s edge-s px-[calc(var(--spacing)*2.5_-_1px)]",
        "whitespace-nowrap font-medium text-body-l",
        "cursor-pointer border-transparent outline-none transition-[color,background-color,box-shadow] duration-150",
        "[&_svg]:-mx-xxs",
        "hover:text-foreground",
        "focus-visible:ring-2 focus-visible:ring-ring",
        "data-disabled:pointer-events-none",
        "data-[orientation=vertical]:w-full data-[orientation=vertical]:justify-start",
        "data-active:text-foreground",
        "data-disabled:opacity-64",
        "sm:h-8 sm:text-body-m",
        "[&_svg:not([class*='size-'])]:size-4.5",
        "sm:[&_svg:not([class*='size-'])]:size-4",
        "[&_svg]:pointer-events-none [&_svg]:shrink-0",
        className,
      )}
      data-slot="tabs-tab"
      {...props}
    />
  );
}

function TabsPanel({ className, ...props }: TabsPrimitive.Panel.Props) {
  return (
    <TabsPrimitive.Panel
      className={cn("flex-1 outline-none", className)}
      data-slot="tabs-content"
      {...props}
    />
  );
}

export {
  Tabs,
  TabsList,
  TabsTab,
  TabsTab as TabsTrigger,
  TabsPanel,
  TabsPanel as TabsContent,
};
