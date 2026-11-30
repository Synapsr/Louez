"use client";

import { useTranslations } from "next-intl";

import { AppTile } from "@/components/dashboard/app-tile";

/**
 * A push notification the way the phone will show it: frosted, the app's
 * tile, its name and the message the app sends once push is on. Sits on a sky
 * (the push dialog's header, the settings card's window).
 */
export const PushNotificationPreview = () => {
  const t = useTranslations("dashboard.settings.notifications.push");

  return (
    <div
      aria-hidden
      className="flex w-full max-w-[17rem] items-start gap-2.5 rounded-[18px] bg-white/75 p-2.5 text-left shadow-[inset_0_0_0_1px_rgb(255_255_255/0.8),0_12px_30px_-12px_rgb(40_70_200/0.45)] backdrop-blur-md dark:bg-white/10 dark:shadow-[inset_0_0_0_1px_rgb(255_255_255/0.12),0_12px_30px_-12px_rgb(0_0_0/0.5)]"
    >
      <AppTile size={30} />
      <div className="min-w-0 pt-0.5">
        <p className="text-foreground text-[12px] leading-none font-semibold">Louez</p>
        <p className="text-foreground/80 mt-1 text-[12px] leading-snug">{t("confirmBody")}</p>
      </div>
    </div>
  );
};
