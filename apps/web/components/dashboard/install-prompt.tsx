"use client";

import * as React from "react";

import { BellRing, Check, Download, EllipsisVertical, Maximize2, SquarePlus } from "lucide-react";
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
  LogoIcon,
  toastManager,
} from "@louez/ui";
import { IconTile } from "@louez/ui/components/icon-tile";

import { PromptBenefits } from "@/components/dashboard/prompt-benefits";

import { useInstallPrompt } from "@/hooks/use-install-prompt";

/** iOS has no install API, so the dialog walks through the manual steps. */
const IosSteps = ({ safari }: { safari: boolean }) => {
  const t = useTranslations("dashboard.installPrompt.ios");

  const steps = [
    {
      icon: safari ? (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="size-4"
          aria-hidden="true"
        >
          <path d="M12 3v12" />
          <path d="m8 7 4-4 4 4" />
          <path d="M8 11H6a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2h-2" />
        </svg>
      ) : (
        <EllipsisVertical className="size-4" />
      ),
      label: safari ? t("step1") : t("step1Other"),
    },
    { icon: <SquarePlus className="size-4" />, label: t("step2") },
    { icon: <Check className="size-4" />, label: t("step3") },
  ];

  return (
    <ol className="flex flex-col gap-l">
      {steps.map((step, index) => (
        <li key={step.label} className="flex items-center gap-l text-body-m">
          <IconTile
            size="xs"
            shape="round"
            tone="muted"
            aria-hidden={false}
            className="text-body-s font-medium"
          >
            {index + 1}
          </IconTile>
          <span className="text-muted-foreground shrink-0">{step.icon}</span>
          <span>{step.label}</span>
        </li>
      ))}
    </ol>
  );
};

/**
 * The offer to install the PWA: a footer row of the sidebar with its dot and
 * its × (prod), and an entry of the account menu. The entry carries the
 * offer in one line and the dialog carries everything else — the benefits,
 * and on iOS the manual "Add to Home Screen" steps that have no programmatic
 * equivalent. The dialog is returned apart so it outlives the menu it is
 * opened from; "Plus tard" hides the entry as the row's close did.
 */
export const useInstallPromptEntry = ({
  ignoreSnooze = false,
}: { ignoreSnooze?: boolean } = {}) => {
  const t = useTranslations("dashboard.installPrompt");
  const { status, promptInstall, dismiss } = useInstallPrompt({ ignoreSnooze });
  const [installing, setInstalling] = React.useState(false);
  const [open, setOpen] = React.useState(false);

  const handleInstall = async () => {
    setInstalling(true);
    try {
      const outcome = await promptInstall();
      if (outcome === "accepted") {
        setOpen(false);
        toastManager.add({ title: t("installedToast"), type: "success" });
      }
    } finally {
      setInstalling(false);
    }
  };

  const handleDismiss = () => {
    setOpen(false);
    dismiss();
  };

  const isActionable = status === "android" || status === "desktop";
  const isWebview = status === "in-app";
  const showIosSteps = status === "ios-safari" || status === "ios-other";

  const dialog = (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogPopup className="max-w-sm">
        {/* The app's mark on the glass key: the app the sheet installs. */}
        <DialogHeader sky="lagon" layout="hero" heroKey={<LogoIcon className="text-white" />}>
          <DialogTitle>{showIosSteps ? t("ios.title") : t("title")}</DialogTitle>
          <DialogDescription>{isWebview ? t("inApp") : t("subtitle")}</DialogDescription>
        </DialogHeader>
        {/* A webview can't install at all: the description is the whole
              answer, so there is nothing to put in the panel. */}
        {!isWebview && (
          <DialogPanel>
            {showIosSteps ? (
              <IosSteps safari={status === "ios-safari"} />
            ) : (
              <PromptBenefits
                items={[
                  { icon: SquarePlus, label: t("benefits.home") },
                  { icon: Maximize2, label: t("benefits.fullscreen") },
                  { icon: BellRing, label: t("benefits.push") },
                ]}
              />
            )}
          </DialogPanel>
        )}
        {/* No toolbar band on a promo sheet: the actions sit on the sheet
              surface, stacked full-width, the commit on top. */}
        <DialogFooter>
          <DialogClose render={<Button variant="ghost" />} onClick={handleDismiss}>
            {t("later")}
          </DialogClose>
          {isActionable && (
            <Button onClick={handleInstall} isPending={installing}>
              <Download />
              {t("install")}
            </Button>
          )}
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );

  return {
    visible: status !== "hidden",
    label: t("sidebarLabel"),
    title: t("title"),
    subtitle: t("subtitle"),
    // iOS and webviews have no install button: the dialog shows the way.
    action: isActionable ? t("install") : t("ios.cta"),
    open: () => setOpen(true),
    /** The footer row's ×: hides the offer, as « Plus tard » does. */
    dismiss: handleDismiss,
    dismissLabel: t("close"),
    // Kept while open: an accepted install hides the offer before it closes.
    dialog: status !== "hidden" || open ? dialog : null,
  };
};
