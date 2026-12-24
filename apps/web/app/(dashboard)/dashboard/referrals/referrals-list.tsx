"use client";

import { Badge } from "@louez/ui";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@louez/ui";
import { Avatar, AvatarFallback, AvatarImage } from "@louez/ui";
import { SparklesSolidIcon, StarSolidIcon, ZapSolidIcon } from "@louez/ui/icons";
import { useTranslations } from "next-intl";
import { useStoreTimezone } from "@/contexts/store-context";
import { formatWrittenDate } from "@/lib/utils/store-date";
import { HomeEmptyState } from "@/components/dashboard/home/home-empty-state";
import { SettingsSection } from "@/components/dashboard/settings-section";
import { useFormatLocale } from "@/hooks/use-format-locale";
import type { ReferralData } from "./queries";

interface ReferralsListProps {
  referrals: ReferralData[];
}

function PlanBadge({ plan }: { plan: string }) {
  const config: Record<
    string,
    {
      label: string;
      icon: React.ReactNode;
      variant: "submitted" | "review" | "success";
    }
  > = {
    pro: {
      label: "Pro",
      icon: <SparklesSolidIcon className="h-3 w-3" />,
      variant: "submitted" as const,
    },
    ultra: {
      label: "Ultra",
      icon: <StarSolidIcon className="h-3 w-3" />,
      variant: "review" as const,
    },
    pay_as_you_go: {
      label: "Pay as you go",
      icon: <ZapSolidIcon className="h-3 w-3" />,
      variant: "success" as const,
    },
  };

  const c = config[plan] || config.pay_as_you_go;

  return (
    <Badge variant={c.variant}>
      {c.icon}
      {c.label}
    </Badge>
  );
}

function StatusBadge({ status }: { status: string }) {
  const t = useTranslations("dashboard.referrals.list.status");

  const variants: Record<string, "success" | "expired" | "failed" | "progress"> = {
    active: "success",
    cancelled: "expired",
    past_due: "failed",
    trialing: "progress",
  };

  return <Badge variant={variants[status] || "expired"}>{t(status)}</Badge>;
}

function RewardBadge({ rewarded }: { rewarded: boolean }) {
  const t = useTranslations("dashboard.referrals.list.reward");

  return rewarded ? (
    <Badge variant="success">{t("rewarded")}</Badge>
  ) : (
    <Badge variant="pending">{t("pending")}</Badge>
  );
}

export function ReferralsList({ referrals }: ReferralsListProps) {
  const { intl: formatLocale } = useFormatLocale();
  const timezone = useStoreTimezone();
  const t = useTranslations("dashboard.referrals.list");

  return (
    <SettingsSection
      title={t("title")}
      description={referrals.length > 0 ? t("count", { count: referrals.length }) : undefined}
    >
      {referrals.length === 0 ? (
        <div className="flex">
          <HomeEmptyState
            illustration="referrals"
            title={t("empty")}
            description={t("emptyDescription")}
          />
        </div>
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("columns.store")}</TableHead>
                <TableHead>{t("columns.joined")}</TableHead>
                <TableHead>{t("columns.plan")}</TableHead>
                <TableHead>{t("columns.status")}</TableHead>
                <TableHead>{t("columns.reward")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {referrals.map((referral) => (
                <TableRow key={referral.id}>
                  <TableCell>
                    <div className="flex items-center gap-l">
                      <Avatar className="h-8 w-8">
                        <AvatarImage src={referral.logoUrl || undefined} />
                        <AvatarFallback className="text-body-s">
                          {referral.name.slice(0, 2).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0">
                        <div className="truncate font-medium">{referral.name}</div>
                        <div className="truncate text-body-m text-muted-foreground">
                          {referral.slug}
                        </div>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {formatWrittenDate(referral.joinedAt, timezone, "day", formatLocale)}
                  </TableCell>
                  <TableCell>
                    <PlanBadge plan={referral.planSlug} />
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={referral.subscriptionStatus} />
                  </TableCell>
                  <TableCell>
                    <RewardBadge rewarded={referral.rewarded} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </SettingsSection>
  );
}
