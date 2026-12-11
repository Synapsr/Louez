"use client";

import { BellOff } from "lucide-react";

import { BellIcon } from "@louez/ui/icons";
import { useTranslations } from "next-intl";

import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  toastManager,
} from "@louez/ui";

import { PushNotificationPreview } from "@/components/dashboard/push-notification-preview";
import { usePushSubscription } from "@/hooks/use-push-subscription";

/**
 * Manage push notifications for the current device. Lives in
 * Settings → Notifications. Hidden where push is unsupported or still loading.
 */
export function PushManageCard() {
  const t = useTranslations("dashboard.settings.notifications.push");
  const tErrors = useTranslations("errors");
  const { state, busy, enable, disable } = usePushSubscription();

  if (state === "loading" || state === "unsupported") return null;

  const handleEnable = async () => {
    const ok = await enable();
    if (!ok) {
      toastManager.add({ title: tErrors("generic"), type: "error" });
      return;
    }
    toastManager.add({ title: t("confirmTitle"), type: "success" });
    // A real notification doubles as proof the pipeline works end to end.
    try {
      const reg = await navigator.serviceWorker.ready;
      await reg.showNotification(t("confirmTitle"), {
        body: t("confirmBody"),
        icon: "/icons/icon-192.png",
        badge: "/icons/icon-192.png",
      });
    } catch {
      /* showNotification can be unavailable — the toast already confirmed */
    }
  };

  const handleDisable = async () => {
    await disable();
    toastManager.add({ title: t("disabledToast") });
  };

  return (
    <Card className="gap-zero overflow-hidden sm:flex-row sm:items-stretch">
      {/* What it looks like: the notification as the phone shows it, on the
          Lagon Ciel, still (a cover, its corner concentric with the card's). */}
      <div className="sky sky-ciel-lagon relative isolate m-m mb-zero flex shrink-0 items-center justify-center overflow-hidden corner-m p-xl sm:mb-m sm:w-64">
        <PushNotificationPreview />
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <CardHeader>
          <CardTitle className="flex items-center gap-m">
            <BellIcon className="shrink-0" />
            {t("title")}
          </CardTitle>
          <CardDescription>{t("description")}</CardDescription>
        </CardHeader>
        <CardContent>
          {state === "ios-needs-install" && (
            <p className="text-muted-foreground text-body-m">{t("iosNeedsInstall")}</p>
          )}

          {state === "denied" && <p className="text-muted-foreground text-body-m">{t("denied")}</p>}

          {state === "prompt" && (
            <Button onClick={handleEnable} isPending={busy}>
              <BellIcon />
              {t("enable")}
            </Button>
          )}

          {state === "subscribed" && (
            <div className="flex flex-wrap items-center justify-between gap-l">
              <p className="text-success text-body-m font-medium">{t("enabled")}</p>
              <Button variant="outline" size="sm" onClick={handleDisable} isPending={busy}>
                <BellOff />
                {t("disable")}
              </Button>
            </div>
          )}
        </CardContent>
      </div>
    </Card>
  );
}
