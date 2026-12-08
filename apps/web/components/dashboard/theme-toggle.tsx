"use client";

import * as React from "react";
import { useTheme } from "next-themes";
import { useTranslations } from "next-intl";

import { cn } from "@louez/utils";
import {
  Button,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@louez/ui";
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
          <span className="text-muted-foreground text-[13px] font-normal">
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

  if (!mounted) {
    return (
      <div className="bg-muted flex items-center justify-center gap-1 rounded-full p-1">
        {themes.map((item) => (
          <div key={item.value} className="size-8 rounded-full" />
        ))}
      </div>
    );
  }

  return (
    <TooltipProvider>
      {/* A segmented control: a stone well, the chosen theme the white pill. */}
      <div className="bg-muted flex items-center justify-center gap-1 rounded-full p-1">
        {themes.map((item) => {
          const Icon = item.icon;
          const isActive = theme === item.value;

          return (
            <Tooltip key={item.value}>
              <TooltipTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon"
                    className={cn(
                      "size-8 rounded-full transition-[background-color,color,box-shadow]",
                      isActive
                        ? "bg-card text-foreground shadow-hairline hover:bg-card"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                    onClick={() => setTheme(item.value)}
                  />
                }
              >
                <Icon className="h-4 w-4" />
                <span className="sr-only">{t(item.labelKey)}</span>
              </TooltipTrigger>
              <TooltipContent side="top" className="text-xs">
                {t(item.labelKey)}
              </TooltipContent>
            </Tooltip>
          );
        })}
      </div>
    </TooltipProvider>
  );
}
