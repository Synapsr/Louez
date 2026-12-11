"use client";

import { useTranslations } from "next-intl";

import {
  SidebarTrigger,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
  useSidebar,
} from "@louez/ui";

import { useTrackedKeyboardHotkey } from "@/hooks/use-tracked-keyboard-shortcut";

export const DashboardSidebarTrigger = () => {
  const t = useTranslations("dashboard.shortcuts.actions");
  const { toggleSidebar } = useSidebar();

  const shortcut = useTrackedKeyboardHotkey("sidebar", toggleSidebar, {
    meta: {
      name: t("sidebar"),
    },
  });

  return (
    <TooltipProvider>
      <Tooltip>
        {/* A corner element of the content panel. The header pads it by s
            (6px) on the left so its glyph, not its hit box, sits as far from
            the panel's edge (about 14px) as the split button's edge does on
            the right (12px). Hover floored at corner-s. */}
        <TooltipTrigger
          render={
            <SidebarTrigger
              className="shrink-0 corner-s in-[.theme-lagon]:corner-s"
              aria-label={t("sidebar")}
            />
          }
        />
        <TooltipContent shortcut={shortcut.label}>{t("sidebar")}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
};
