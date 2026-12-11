"use client";

import { log } from "evlog/next/client";
import { Check, Copy, ExternalLink } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";
import { IconTile } from "@louez/ui/components/icon-tile";
import { useCopyToClipboard } from "@louez/ui/hooks/use-copy-to-clipboard";

import { withVisitSource } from "@/lib/visibility/util.visit-source";

import { useVisibilityAnalytics, type VisibilityPlacement } from "./use-visibility-analytics";

const GOOGLE_BUSINESS_URL = "https://business.google.com/";
const COPIED_FEEDBACK_MS = 2000;

interface GoogleBusinessPanelProps {
  storeId: string;
  storeUrl: string;
  placement: VisibilityPlacement;
}

/**
 * How to put the booking link on the store's Google profile: the "Website"
 * field, which every category has, and "Bookings" where Google offers it.
 * The link is marked `via=google`, so the visits it brings are counted.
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

  const steps = [t("step1"), t("step2"), t("step3")];

  return (
    <div className="space-y-xl">
      <ol className="space-y-l">
        {steps.map((step, index) => (
          <li key={step} className="flex gap-l text-body-m">
            <IconTile
              size="xs"
              shape="round"
              aria-hidden={false}
              className="text-body-s font-heavy tabular-nums"
            >
              {index + 1}
            </IconTile>
            <span className="pt-xxs">{step}</span>
          </li>
        ))}
      </ol>
      {/* Stacked: the dialog is narrow and « Ouvrir Google Business Profile »
          ran past its edge side by side. */}
      <div className="flex flex-col gap-m">
        <Button variant="outline" onClick={() => void copy(link)}>
          {copied ? <Check /> : <Copy />}
          {copied ? t("copied") : t("copyLink")}
        </Button>
        <Button render={<a href={GOOGLE_BUSINESS_URL} target="_blank" rel="noopener noreferrer" />}>
          <ExternalLink />
          {t("open")}
        </Button>
      </div>
    </div>
  );
};
