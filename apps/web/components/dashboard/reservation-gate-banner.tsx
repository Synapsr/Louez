import Link from "next/link";

import { getLocale, getTranslations } from "next-intl/server";

import { Alert, AlertAction, AlertDescription, AlertTitle, Button } from "@louez/ui";
import { InfoCircleIcon, TriangleAlertIcon } from "@louez/ui/icons";
import type { MemberRole } from "@louez/utils";

import { getEffectivePolicy } from "@/lib/billing/policy";
import { BILLING_SETTINGS_PATH } from "@/lib/billing/billing-routes";
import { canManageBilling, reservationGateBanner } from "@/lib/billing/reservation-gate-banner";
import { log } from "@/lib/evlog";
import { PurchaseEntry } from "@/components/native/purchase-entry";

type ReservationGateBannerProps = {
  storeId: string;
  role: MemberRole;
};

/**
 * The dashboard banner of the card gate (README §8.4): when the store's policy pauses
 * new reservations or carries a notice. Outside service mode the effective policy is built in, allows
 * reservations and has no notice, so nothing renders.
 */
export const ReservationGateBanner = async ({ storeId, role }: ReservationGateBannerProps) => {
  const [effective, locale] = await Promise.all([
    // It renders on every dashboard page: a failed read hides the banner, not the page.
    getEffectivePolicy(storeId, new Date()).catch((error: unknown) => {
      log.error(
        "billing",
        `card gate banner: policy read failed for store ${storeId}: ${error instanceof Error ? error.message : String(error)}`,
      );
      return null;
    }),
    getLocale(),
  ]);
  const banner = effective ? reservationGateBanner(effective, locale) : null;
  if (!banner) return null;

  const t = await getTranslations("dashboard.reservationGate");
  const paused = banner.kind === "paused";
  return (
    // A strip across the top of the page, flush under the header and against
    // both edges (it takes the content's gutter back), striped end to end.
    // Paused reservations are news the owner must hear at once, said as the
    // problem and its fix (« no billing card »); a notice waits its turn.
    <Alert
      layout="banner"
      variant={paused ? "warning" : "info"}
      role={paused ? "alert" : "status"}
      className="-mx-(--dashboard-gutter) -mt-(--dashboard-gutter) mb-xl w-auto before:[mask-image:none]"
    >
      {paused ? <TriangleAlertIcon /> : <InfoCircleIcon />}
      <AlertTitle>{paused ? t(`paused.${banner.reason}.title`) : t("noticeTitle")}</AlertTitle>
      <AlertDescription>
        {paused
          ? t(`paused.${banner.reason}.description`)
          : (banner.label ?? t("noticeDescription"))}
      </AlertDescription>
      {canManageBilling(role) && (
        // The card is added outside the Louez app (lib/native/purchases.ts).
        <PurchaseEntry>
          <AlertAction>
            <Button size="sm" render={<Link href={BILLING_SETTINGS_PATH} />}>
              {paused ? t(`paused.${banner.reason}.action`) : t("manageBilling")}
            </Button>
          </AlertAction>
        </PurchaseEntry>
      )}
    </Alert>
  );
};
