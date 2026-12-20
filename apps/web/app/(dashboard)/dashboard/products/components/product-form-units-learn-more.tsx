"use client";

import { useState } from "react";

import { useTranslations } from "next-intl";

import { Popover, PopoverContent, PopoverTrigger } from "@louez/ui";
import { CalendarCheckIcon, PurchaseIcon, TagIcon } from "@louez/ui/icons";

import { WhatsNewLinkCard } from "@/components/dashboard/whats-new-link-card";

/** "Learn more" about per-unit tracking: a blue link under its card's line, so
 *  the title keeps one help icon (the examples' « ? »), as the other cards. */
export const ProductFormUnitsLearnMore = () => {
  const t = useTranslations("dashboard.products.form.unitTracking");
  // Controlled for one reason: the changelog card can lift a demo into the media
  // viewer, which is portalled to the body. Every press in there would read as an
  // outside press and dismiss the popover — and the viewer with it — so closing
  // is refused while the demo is up.
  const [open, setOpen] = useState(false);
  const [isDemoViewerOpen, setIsDemoViewerOpen] = useState(false);

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (!next && isDemoViewerOpen) return;
        setOpen(next);
      }}
    >
      <PopoverTrigger
        render={
          <button
            type="button"
            className="text-primary-ink focus-visible:ring-ring/50 corner-s text-body-s font-heavy underline-offset-2 outline-none hover:underline focus-visible:ring-2 max-sm:py-s"
          />
        }
      >
        {t("learnMore")}
      </PopoverTrigger>
      <PopoverContent className="w-80">
        <div className="space-y-l">
          <p className="text-body-m font-medium">{t("modeUnits")}</p>
          <p className="text-muted-foreground text-body-m">{t("toggleDescription")}</p>
          <ul className="text-muted-foreground space-y-s text-body-m">
            <li className="flex items-start gap-m">
              <TagIcon className="mt-xxs h-4 w-4 shrink-0" />
              {t("benefitIdentify")}
            </li>
            <li className="flex items-start gap-m">
              <CalendarCheckIcon className="mt-xxs h-4 w-4 shrink-0" />
              {t("benefitAvailability")}
            </li>
            <li className="flex items-start gap-m">
              <PurchaseIcon className="mt-xxs h-4 w-4 shrink-0" />
              {t("benefitInventory")}
            </li>
          </ul>
          {/* The popover sells the mode in three lines; the changelog entry is
              where the whole thing is explained. */}
          <WhatsNewLinkCard
            announcementId="product-variants"
            onMediaViewerOpenChange={setIsDemoViewerOpen}
          />
        </div>
      </PopoverContent>
    </Popover>
  );
};
