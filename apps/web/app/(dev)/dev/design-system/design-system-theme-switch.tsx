"use client";

import { useSyncExternalStore } from "react";

import { useTheme } from "next-themes";

import { ToggleGroup, ToggleGroupItem } from "@louez/ui";
import { MonitorIcon, MoonIcon, SunIcon } from "@louez/ui/icons";

const THEMES = [
  { value: "light", label: "Clair", icon: SunIcon },
  { value: "dark", label: "Sombre", icon: MoonIcon },
  { value: "system", label: "Système", icon: MonitorIcon },
] as const;

const subscribeNothing = () => () => {};

/** Light, dark or system, through the back office's own next-themes provider. */
export const DesignSystemThemeSwitch = () => {
  const { theme, setTheme } = useTheme();
  // next-themes only knows the choice once mounted: no pressed item on the server.
  const mounted = useSyncExternalStore(
    subscribeNothing,
    () => true,
    () => false,
  );

  return (
    <ToggleGroup
      aria-label="Mode de couleur"
      variant="outline"
      size="sm"
      value={mounted && theme ? [theme] : []}
      onValueChange={(next) => {
        const [choice] = next;
        if (choice) setTheme(choice);
      }}
    >
      {THEMES.map(({ value, label, icon: Icon }) => (
        <ToggleGroupItem key={value} value={value} aria-label={label}>
          <Icon aria-hidden />
          <span className="max-sm:sr-only">{label}</span>
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
};
