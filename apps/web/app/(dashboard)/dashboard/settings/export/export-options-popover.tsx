"use client";

import type { ReactNode } from "react";

import { useTranslations } from "next-intl";

import { Button, Popover, PopoverPopup, PopoverTrigger } from "@louez/ui";

/** The rare settings of an export, behind a small « Options » beside its name. */
export const ExportOptionsPopover = ({ children }: { children: ReactNode }) => {
  const t = useTranslations("dashboard.settings.export");
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="link"
            size="xs"
            className="text-muted-foreground h-auto p-zero font-regular"
          />
        }
      >
        {t("options")}
      </PopoverTrigger>
      <PopoverPopup align="start" className="w-[min(28rem,calc(100vw-2rem))]">
        <div className="space-y-l p-s">{children}</div>
      </PopoverPopup>
    </Popover>
  );
};
