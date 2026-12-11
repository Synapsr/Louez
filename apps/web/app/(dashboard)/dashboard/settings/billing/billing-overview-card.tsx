import { getTranslations } from "next-intl/server";

import { Alert, AlertDescription, Badge } from "@louez/ui";
import { ShieldCheckIcon, WarningIcon } from "@louez/ui/icons";

import { SettingsSection } from "@/components/dashboard/settings-section";
import type { BillingOverview } from "@/lib/billing/billing-overview";

type BillingOverviewCardProps = {
  overview: BillingOverview;
};

/**
 * The store's offer and card gate, from the cached policy: what Louez enforces now.
 * The labels are the service's words, shown as text.
 */
export const BillingOverviewCard = async ({ overview }: BillingOverviewCardProps) => {
  const t = await getTranslations("dashboard.settings.billing");
  const blocked = overview.blockedReason !== null;

  return (
    <SettingsSection
      title={t("offerTitle")}
      action={
        <Badge variant={blocked ? "warning" : "success"}>
          {blocked ? t("status.blocked") : t("status.accepting")}
        </Badge>
      }
    >
      <div className="space-y-xl">
      {overview.offer ? (
        <p className="font-medium">{overview.offer}</p>
      ) : (
        <p className="text-muted-foreground text-body-m">{t("offerPending")}</p>
      )}

      {overview.blockedReason && (
        <Alert variant="warning">
          <WarningIcon />
          <AlertDescription>{t(`blocked.${overview.blockedReason}`)}</AlertDescription>
        </Alert>
      )}

      {overview.notice && <p className="text-muted-foreground text-body-m">{overview.notice}</p>}

      {overview.readOnly && (
        <Alert variant="info">
          <ShieldCheckIcon />
          <AlertDescription>{t("readOnly")}</AlertDescription>
        </Alert>
      )}
      </div>
    </SettingsSection>
  );
};
