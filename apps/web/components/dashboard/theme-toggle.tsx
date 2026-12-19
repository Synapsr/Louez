"use client";

import * as React from "react";
import { useTheme } from "next-themes";
import { useTranslations } from "next-intl";

import {
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@louez/ui";
import { SegmentedControl, SegmentedControlItem } from "@louez/ui/components/segmented-control";
import { CheckIcon, MonitorIcon, MoonIcon, SunIcon } from "@louez/ui/icons";

const themes = [
  { value: "light", icon: SunIcon, labelKey: "light" },
  { value: "dark", icon: MoonIcon, labelKey: "dark" },
  { value: "system", icon: MonitorIcon, labelKey: "system" },
] as const;

export function ThemeMenuSub() {
  const { theme, setTheme } = useTheme();
  const t = useTranslations("dashboard.theme");
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <MonitorIcon />
        <span className="flex-1">{t("label")}</span>
        {/* The current choice, read without opening the submenu. */}
        {mounted && theme && (
          <span className="text-muted-foreground text-body-m font-regular">
            {t(theme as (typeof themes)[number]["labelKey"])}
          </span>
        )}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="w-44">
        {themes.map((item) => {
          const Icon = item.icon;
          const isActive = mounted && theme === item.value;

          return (
            <DropdownMenuItem
              key={item.value}
              onClick={() => setTheme(item.value)}
              className="cursor-pointer"
            >
              <Icon className="h-4 w-4" />
              <span>{t(item.labelKey)}</span>
              {isActive && <CheckIcon className="ml-auto h-4 w-4" />}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const t = useTranslations("dashboard.theme");
  const [mounted, setMounted] = React.useState(false);

  // Avoid hydration mismatch
  React.useEffect(() => {
    setMounted(true);
  }, []);

  // Nothing is chosen until mounted: the server cannot know the theme, so
  // the first paint matches it (no hydration mismatch).
  const value = mounted && theme ? theme : "";

  return (
    <TooltipProvider>
      {/* A segmented control: a well, the chosen theme the white segment. */}
      <SegmentedControl
        value={value}
        onValueChange={(next) => setTheme(next as string)}
        aria-label={t("label")}
      >
        {themes.map((item) => {
          const Icon = item.icon;

          return (
            <Tooltip key={item.value}>
              <TooltipTrigger
                render={
                  // Square, icon-only segments, as the icon buttons they were.
                  <SegmentedControlItem value={item.value} className="w-8 px-zero" />
                }
              >
                <Icon className="size-4" />
                <span className="sr-only">{t(item.labelKey)}</span>
              </TooltipTrigger>
              <TooltipContent side="top" className="text-body-s">
                {t(item.labelKey)}
              </TooltipContent>
            </Tooltip>
          );
        })}
      </SegmentedControl>
    </TooltipProvider>
  );
}
