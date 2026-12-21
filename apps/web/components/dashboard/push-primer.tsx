"use client";

import * as React from "react";

import { BellRing, MonitorSmartphone, PowerOff } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  Button,
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  toastManager,
} from "@louez/ui";

import { PromptBenefits } from "@/components/dashboard/prompt-benefits";
import { PushNotificationPreview } from "@/components/dashboard/push-notification-preview";

import { useNativeApp } from "@/hooks/use-native-app";
import { usePushSubscription } from "@/hooks/use-push-subscription";

const DISMISS_KEY = "louez:push-primer-dismissed-at";
const DISMISS_TTL_MS = 30 * 24 * 60 * 60 * 1000; // ~30 days

/**
 * The offer to enable push notifications when the current device supports
 * them and is not subscribed yet: a footer row of the sidebar with its dot and
 * its × (prod), and an entry of the account menu. The entry is one line; the case for turning them on lives in
 * the dialog it opens, returned apart so it outlives the menu. Pairs with the
 * Push card of « Vos canaux » in Settings → Notifications.
 */
export const usePushPrimerEntry = () => {
  const t = useTranslations("dashboard.settings.notifications.push");
  const tInstall = useTranslations("dashboard.installPrompt");
  const tErrors = useTranslations("errors");
  const { state, busy, enable } = usePushSubscription();
  const { isNativeApp } = useNativeApp();
  const [dismissed, setDismissed] = React.useState<boolean | null>(null);
  const [open, setOpen] = React.useState(false);

  React.useEffect(() => {
    try {
      const raw = window.localStorage.getItem(DISMISS_KEY);
      const at = raw ? Number(raw) : 0;
      setDismissed(Boolean(at) && Date.now() - at < DISMISS_TTL_MS);
    } catch {
      setDismissed(false);
    }
  }, []);

  // Only offer when push can be enabled here and now (not iOS-needs-install,
  // not denied, not already on). Hidden until resolved to avoid any flash.
  const visible = state === "prompt" && dismissed === false;

  const handleEnable = async () => {
    const ok = await enable();
    if (!ok) {
      toastManager.add({ title: tErrors("generic"), type: "error" });
      return;
    }
    setOpen(false);
    toastManager.add({ title: t("confirmTitle"), type: "success" });
    // The app has no service worker: its notifications come from the phone.
    if (isNativeApp) return;
    try {
      const reg = await navigator.serviceWorker.ready;
      await reg.showNotification(t("confirmTitle"), {
        body: t("confirmBody"),
        icon: "/icons/icon-192.png",
        badge: "/icons/icon-192.png",
      });
    } catch {
      /* already confirmed via toast */
    }
  };

  const handleDismiss = () => {
    try {
      window.localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      /* private mode — just hide for this session */
    }
    setOpen(false);
    setDismissed(true);
  };

  const dialog = (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogPopup className="max-w-sm">
        {/* What it will look like: the notification, as the phone shows it,
              centred on the sky like the install sheet's key. */}
        <DialogHeader sky="lagon" layout="hero" heroArt={<PushNotificationPreview />}>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <PromptBenefits
            items={[
              { icon: BellRing, label: t("benefits.instant") },
              { icon: PowerOff, label: t("benefits.closed") },
              { icon: MonitorSmartphone, label: t("benefits.device") },
            ]}
          />
        </DialogPanel>
        {/* No toolbar band on a promo sheet: the actions sit on the sheet
              surface, stacked full-width, the commit on top. */}
        <DialogFooter variant="stacked">
          <DialogClose render={<Button variant="ghost" size="lg" />} onClick={handleDismiss}>
            {tInstall("later")}
          </DialogClose>
          <Button size="xl" onClick={handleEnable} isPending={busy}>
            <BellRing />
            {t("enable")}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );

  return {
    visible,
    label: t("sidebarLabel"),
    open: () => setOpen(true),
    /** The footer row's ×: puts the offer away for a month, as « Plus tard » does. */
    dismiss: handleDismiss,
    dismissLabel: tInstall("close"),
    // Kept while open: enabling push flips the state before the dialog closes.
    dialog: visible || open ? dialog : null,
  };
};
