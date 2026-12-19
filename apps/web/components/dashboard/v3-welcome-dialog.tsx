"use client";

import { useEffect, useRef, useState } from "react";

import Link from "next/link";

import { useMutation } from "@tanstack/react-query";
import { log } from "evlog/next/client";
import { ArrowLeft, ArrowRight, ArrowUpRight, Check, XIcon } from "lucide-react";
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
import { cn } from "@louez/utils";

import { accountMutations } from "@/lib/queries/account.queries";
import { getWhatsNewDetailHref, V3_RELEASE } from "@/lib/whats-new.constants";

import { V3_WELCOME_NOTICE_ID } from "./util.v3-welcome";
import { V3WelcomeAgenda } from "./v3-welcome-agenda";
import { V3WelcomeBooking } from "./v3-welcome-booking";
import { V3WelcomeHelp } from "./v3-welcome-help";
import { isWelcomeDue } from "./welcome-overlay";

const steps = [
  { id: "home", title: "title", sky: "lagon", Art: V3WelcomeAgenda },
  { id: "booking", title: "bookingTitle", sky: "bleu", Art: V3WelcomeBooking },
  { id: "help", title: "problem", sky: "prune", Art: V3WelcomeHelp },
] as const;

const SWIPE_DISTANCE = 48;

interface V3WelcomeDialogProps {
  /** Replaying the tour never changes the account's first-visit preference. */
  replay?: boolean;
  detailsHref?: string;
}

export const V3WelcomeDialog = ({
  replay = false,
  detailsHref = getWhatsNewDetailHref(V3_RELEASE.id),
}: V3WelcomeDialogProps) => {
  const t = useTranslations("dashboard");
  const common = useTranslations("common");
  const { close } = useUiLabels();
  const [open, setOpen] = useState<boolean | null>(null);
  const [index, setIndex] = useState(0);
  const { id, title, sky, Art } = steps[index];
  const last = index === steps.length - 1;
  const continueButton = useRef<HTMLButtonElement>(null);
  const swipeStart = useRef<React.Touch | null>(null);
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
    if (!replay) dismissal.mutate({ noticeId: V3_WELCOME_NOTICE_ID });
  };

  const goTo = (next: number) => {
    if (next < 0 || next >= steps.length) return;
    // Keep focus inside the dialog even when the back button disappears.
    if (next === 0) continueButton.current?.focus({ preventScroll: true });
    setIndex(next);
  };

  const labels = {
    action: t("home.header.cta.addReservation"),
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
      <DialogPopup
        className="sm:max-w-md"
        initialFocus={continueButton}
        showCloseButton={false}
        onKeyDown={(event) => {
          if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          event.preventDefault();
          goTo(index + (event.key === "ArrowRight" ? 1 : -1));
        }}
      >
        <DialogPanel className="p-zero!">
          <DialogHeader
            sky={sky}
            layout="hero"
            onTouchStart={(event) => {
              const control = event.target instanceof Element && event.target.closest("a, button");
              swipeStart.current = event.touches.length === 1 && !control ? event.touches[0] : null;
            }}
            onTouchEnd={(event) => {
              const start = swipeStart.current;
              swipeStart.current = null;
              const end = event.changedTouches[0];
              if (!start || !end || start.identifier !== end.identifier) return;
              // Leave scrolling and the sheet's downward dismissal to the drawer.
              const distance = end.clientX - start.clientX;
              if (
                Math.abs(distance) < SWIPE_DISTANCE ||
                Math.abs(distance) <= Math.abs(end.clientY - start.clientY)
              ) {
                return;
              }
              goTo(index + (distance < 0 ? 1 : -1));
            }}
            className="[--sky-band:13rem] max-sm:[--sky-band:11.5rem] [@media(max-height:700px)]:[--sky-band:9rem]"
            heroArt={
              <span
                key={id}
                className="flex w-full justify-center max-sm:px-10 max-sm:[@media(max-height:700px)]:px-xxl motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 motion-safe:duration-(--motion-large-duration) motion-safe:ease-(--motion-large-easing) [@media(max-height:700px)]:scale-85"
              >
                <Art />
              </span>
            }
          >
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
            <div className="flex flex-col gap-m" aria-live="polite" aria-atomic="true">
              <span className="sr-only">
                {t("home.path.stepOf", { current: index + 1, total: steps.length })}
              </span>
              <DialogTitle className="text-balance leading-tight">
                {t(`v3Welcome.${title}`)}
              </DialogTitle>
              <DialogDescription className="text-pretty">
                {id === "home" ? (
                  t("v3Welcome.intro")
                ) : (
                  <>
                    <span className="hidden md:inline">
                      {t.rich(`v3Welcome.${id}Desktop`, labels)}
                    </span>
                    <span className="md:hidden">{t.rich(`v3Welcome.${id}Mobile`, labels)}</span>
                  </>
                )}
              </DialogDescription>
            </div>
            {last && (
              <Link
                href={detailsHref}
                onClick={dismiss}
                className="inline-flex w-fit items-center gap-xs corner-s text-body-m font-medium underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring"
              >
                {t("v3Welcome.details")}
                <ArrowUpRight aria-hidden className="size-4" />
              </Link>
            )}
          </DialogHeader>
        </DialogPanel>
        <DialogFooter variant="bare">
          <div className="flex w-full items-center gap-m">
            <span aria-hidden className="me-auto flex items-center gap-s">
              {steps.map((step) => (
                <span
                  key={step.id}
                  className={cn(
                    "h-1.5 corner-full motion-safe:transition-[width,background-color] motion-safe:duration-(--motion-duration) motion-safe:ease-(--motion-easing)",
                    step.id === id ? "w-5 bg-foreground" : "w-1.5 bg-foreground/20",
                  )}
                />
              ))}
            </span>
            {index > 0 && (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-10 max-sm:w-12!"
                      aria-label={common("previous")}
                      aria-keyshortcuts="ArrowLeft"
                      onClick={() => goTo(index - 1)}
                    />
                  }
                >
                  <ArrowLeft />
                </TooltipTrigger>
                <TooltipContent>{common("previous")}</TooltipContent>
              </Tooltip>
            )}
            <Button
              ref={continueButton}
              size="lg"
              className="max-sm:w-auto!"
              aria-keyshortcuts={last ? undefined : "ArrowRight"}
              onClick={() => (last ? dismiss() : goTo(index + 1))}
            >
              {last ? t("v3Welcome.finish") : common("next")}
              {last ? <Check /> : <ArrowRight />}
            </Button>
          </div>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
};
