import { CheckCircle2 } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { Alert, AlertDescription } from "@louez/ui";

import { AiCreditsTopupUrlCleanup } from "@/components/dashboard/ai-credits-topup-url-cleanup";
import { InfoCallout } from "@/components/dashboard/info-callout";

interface AiCreditsTopupBannersProps {
  /** Raw `?topup=`: Stripe returns to whichever page started the recharge. */
  topup?: string;
}

/**
 * The acknowledgement of a Stripe round-trip, shown on whichever AI page the
 * recharge started from. It lives here rather than in each page because the
 * wallet is reachable from the assistant sections and from its own page, and
 * Stripe hands the merchant back to the exact one they left.
 */
export const AiCreditsTopupBanners = async ({ topup }: AiCreditsTopupBannersProps) => {
  if (topup !== "success" && topup !== "cancelled") {
    return null;
  }

  const t = await getTranslations("dashboard.aiCredits");

  if (topup === "cancelled") {
    return (
      <>
        <InfoCallout>{t("topupCancelled")}</InfoCallout>
        <AiCreditsTopupUrlCleanup />
      </>
    );
  }

  return (
    <>
      <Alert variant="success">
        <CheckCircle2 />
        <AlertDescription>{t("topupSuccess")}</AlertDescription>
      </Alert>
      <AiCreditsTopupUrlCleanup />
    </>
  );
};
