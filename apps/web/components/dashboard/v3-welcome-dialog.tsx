"use client";

import { useEffect, useRef, useState } from "react";

import Link from "next/link";

import { useMutation } from "@tanstack/react-query";
import { log } from "evlog/next/client";
import { Smartphone, XIcon } from "lucide-react";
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
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  useUiLabels,
} from "@louez/ui";
import { CalendarPlusIcon, HelpLineIcon, HomeLineIcon } from "@louez/ui/icons";

import { accountMutations } from "@/lib/queries/account.queries";
import { getWhatsNewDetailHref, V3_RELEASE } from "@/lib/whats-new.constants";

import { PromptBenefits } from "./prompt-benefits";
import { V3_WELCOME_NOTICE_ID } from "./util.v3-welcome";
import { V3WelcomePreview } from "./v3-welcome-preview";
import { isWelcomeDue } from "./welcome-overlay";

export const V3WelcomeDialog = () => {
  const t = useTranslations("dashboard");
  const { close } = useUiLabels();
  const [open, setOpen] = useState<boolean | null>(null);
  const continueButton = useRef<HTMLButtonElement>(null);
  const dismissal = useMutation({
    ...accountMutations.dismissNotice(),
    retry: 1,
    onError: () => log.warn({ action: "v3_welcome_dismiss_failed" }),
  });

  useEffect(() => {
    // Let onboarding and actions opened from a deep link take priority.
    if (
      isWelcomeDue() ||
      document.querySelector('[role="dialog"]:not([hidden]), [role="alertdialog"]:not([hidden])')
    ) {
      return;
    }
    // A cached dashboard can become visible again after the user closed the dialog.
    setOpen((current) => current ?? true);
  }, []);

  const dismiss = () => {
    setOpen(false);
    dismissal.mutate({ noticeId: V3_WELCOME_NOTICE_ID });
  };
  const labels = {
    help: t("sidebar.help"),
    menu: t("navigation.menu"),
    strong: (words: React.ReactNode) => (
      <strong className="font-heavy text-foreground">{words}</strong>
    ),
  };

  return (
    <Dialog
      open={open === true}
      onOpenChange={(next) => {
        if (!next) dismiss();
      }}
    >
      <DialogPopup className="sm:max-w-md" initialFocus={continueButton} showCloseButton={false}>
        <DialogPanel className="p-zero!">
          <DialogHeader sky="lagon" layout="hero" heroArt={<V3WelcomePreview />}>
            {/* On short screens the sky scrolls away. Keep its close control off the text. */}
            <Tooltip>
              <TooltipTrigger
                render={
                  <DialogClose
                    aria-label={close}
                    className="absolute top-2 end-2 sm:top-(--space-l) sm:end-(--space-l)"
                    render={
                      <Button
                        variant="ghost"
                        size="icon"
                        className="max-sm:size-11 max-sm:bg-muted max-sm:text-muted-foreground sm:text-white sm:hover:bg-white sm:hover:text-pierre-950"
                      />
                    }
                  />
                }
              >
                <XIcon />
              </TooltipTrigger>
              <TooltipContent>{close}</TooltipContent>
            </Tooltip>
            <DialogTitle>{t("v3Welcome.title")}</DialogTitle>
            <DialogDescription>{t("v3Welcome.intro")}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-xl px-xxl pb-m text-pretty max-sm:gap-l max-sm:pb-xs">
            <PromptBenefits
              items={[
                { icon: HomeLineIcon, label: t("v3Welcome.home") },
                { icon: CalendarPlusIcon, label: t("v3Welcome.booking") },
                { icon: Smartphone, label: t("v3Welcome.mobile") },
              ]}
            />
            <div className="flex items-start gap-m corner-l bg-muted p-l text-body-m">
              <HelpLineIcon className="mt-0.5 size-4 shrink-0" />
              <div className="flex flex-col gap-xs">
                <p className="font-heavy">{t("v3Welcome.problem")}</p>
                <p className="hidden text-muted-foreground md:block">
                  {t.rich("v3Welcome.helpDesktop", labels)}
                </p>
                <p className="text-muted-foreground md:hidden">
                  {t.rich("v3Welcome.helpMobile", labels)}
                </p>
              </div>
            </div>
          </div>
        </DialogPanel>
        <DialogFooter variant="stacked">
          <Button
            data-dismiss
            variant="ghost"
            role="link"
            render={<Link href={getWhatsNewDetailHref(V3_RELEASE.id)} />}
            onClick={dismiss}
          >
            {t("v3Welcome.details")}
          </Button>
          <DialogClose render={<Button ref={continueButton} size="lg" />}>
            {t("v3Welcome.continue")}
          </DialogClose>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
};
