"use client";

import type { ReactNode } from "react";

import { log } from "evlog/next/client";
import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";
import { useCopyToClipboard } from "@louez/ui/hooks/use-copy-to-clipboard";
import { CheckIcon, CopyIcon, ExternalLinkIcon } from "@louez/ui/icons";

import { cn } from "@louez/utils";

import { withVisitSource } from "@/lib/visibility/util.visit-source";

import { useVisibilityAnalytics, type VisibilityPlacement } from "./use-visibility-analytics";

const GOOGLE_BUSINESS_URL = "https://business.google.com/";
const COPIED_FEEDBACK_MS = 2000;

interface GoogleBusinessPanelProps {
  storeId: string;
  storeUrl: string;
  placement: VisibilityPlacement;
}

/** One step: its round number on a thread down to the next, its words, then what it needs. */
const Step = ({
  index,
  last,
  children,
  action,
}: {
  index: number;
  last?: boolean;
  children: ReactNode;
  action?: ReactNode;
}) => (
  <li className="relative flex gap-l">
    {!last && (
      <span
        aria-hidden
        className="bg-border absolute start-3 top-7 bottom-0 w-px -translate-x-1/2"
      />
    )}
    {/* The same round number as the guide's steps. */}
    <span className="text-muted-foreground bg-background flex size-6 shrink-0 items-center justify-center rounded-full text-body-s font-medium tabular-nums edge-s">
      {index}
    </span>
    <div className={cn("min-w-0 flex-1 space-y-m pt-xxs", !last && "pb-xl")}>
      <p className="text-body-m text-pretty">{children}</p>
      {action}
    </div>
  </li>
);

/**
 * How to put the booking link on the store's Google profile: the "Website"
 * field, which every category has, and "Bookings" where Google offers it.
 * Each step carries what it needs (the profile to open, the link to paste),
 * so nothing waits under the list. The link is marked `via=google`, so the
 * visits it brings are counted.
 */
export const GoogleBusinessPanel = ({ storeId, storeUrl, placement }: GoogleBusinessPanelProps) => {
  const t = useTranslations("dashboard.visibility.google");
  const analytics = useVisibilityAnalytics(storeId);
  const link = withVisitSource(storeUrl, "google");
  const { copy, copied } = useCopyToClipboard({
    timeout: COPIED_FEEDBACK_MS,
    onCopy: () => analytics.shareUsed(placement, "google", "store"),
    onError: (error) => log.warn({ action: "visibility_google_copy_failed", error: String(error) }),
  });

  return (
    <ol>
      <Step
        index={1}
        action={
          <Button
            size="sm"
            variant="outline"
            render={<a href={GOOGLE_BUSINESS_URL} target="_blank" rel="noopener noreferrer" />}
          >
            {t("open")}
            <ExternalLinkIcon aria-hidden />
          </Button>
        }
      >
        {t("step1")}
      </Step>
      <Step index={2}>{t("step2")}</Step>
      <Step
        index={3}
        last
        action={
          // The link itself, readable, with its copy button inside the same pill.
          <div className="bg-muted/60 flex items-center gap-s corner-full ps-l pe-xs py-xs edge-s">
            <span className="text-muted-foreground min-w-0 flex-1 truncate text-body-s">
              {link}
            </span>
            <Button size="xs" onClick={() => void copy(link)}>
              {copied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
              {copied ? t("copied") : t("copyLink")}
            </Button>
          </div>
        }
      >
        {t("step3")}
      </Step>
    </ol>
  );
};
