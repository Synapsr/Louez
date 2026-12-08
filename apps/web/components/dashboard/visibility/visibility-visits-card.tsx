"use client";

import type { ComponentType } from "react";

import {
  Facebook,
  Globe,
  Link,
  Mail,
  MapPin,
  MessageCircle,
  MessageSquare,
  QrCode,
} from "lucide-react";
import { useTranslations } from "next-intl";

import {
  VISIT_SOURCES,
  type VisibilityView,
  type VisitSource,
} from "@louez/api/contracts/visibility";
import { VisibilityLineIcon } from "@louez/ui/icons";

import { EmptyKey } from "@/components/dashboard/shared/empty-key";

import { DashboardSectionCard } from "@/components/dashboard/shared/dashboard-section-card";

const SOURCE_ICONS: Record<VisitSource, ComponentType<{ className?: string }>> = {
  whatsapp: MessageCircle,
  sms: MessageSquare,
  email: Mail,
  facebook: Facebook,
  copy: Link,
  qr: QrCode,
  google: MapPin,
};

interface VisibilityVisitsCardProps {
  visits: VisibilityView["visits"];
  className?: string;
}

/** One channel: its icon, its name, its share of the visits as a bar, its count. */
const SourceRow = ({
  source,
  visits,
  max,
}: {
  source: VisitSource;
  visits: number;
  max: number;
}) => {
  const t = useTranslations("dashboard.visibility.visits");
  const Icon = SOURCE_ICONS[source];

  return (
    <li className="grid grid-cols-[1.75rem_minmax(5rem,8rem)_minmax(0,1fr)_2.5rem] items-center gap-3 text-sm">
      <span className="bg-muted text-muted-foreground flex size-7 items-center justify-center rounded-lg">
        <Icon className="size-3.5" />
      </span>
      <span className="truncate">{t(`sources.${source}`)}</span>
      <span className="bg-muted h-1.5 overflow-hidden rounded-full">
        <span
          className="bg-primary block h-full rounded-full transition-[width] duration-500"
          style={{ width: max > 0 ? `${(visits / max) * 100}%` : "0%" }}
        />
      </span>
      <span className="text-right font-medium tabular-nums">{visits}</span>
    </li>
  );
};

/**
 * The visits the guide's marked links brought, by channel, the best first.
 * Empty, a plain empty state: the page's glass icon, « Pas encore de visite »,
 * and where they will be counted.
 */
export const VisibilityVisitsCard = ({ visits, className }: VisibilityVisitsCardProps) => {
  const t = useTranslations("dashboard.visibility");
  const isEmpty = visits.total === 0;
  const rows = [...visits.bySource]
    .filter((row) => VISIT_SOURCES.includes(row.source))
    .sort((a, b) => b.visits - a.visits);
  const max = Math.max(0, ...rows.map((row) => row.visits));

  return (
    <DashboardSectionCard
      accent="progress"
      action={
        isEmpty ? undefined : (
          <span className="text-2xl font-semibold tabular-nums">{visits.total}</span>
        )
      }
      className={className}
      description={t("visits.period")}
      icon={Globe}
      title={t("visits.title")}
    >
      {isEmpty ? (
        <div className="flex flex-col items-center gap-2 px-4 py-6 text-center">
          <EmptyKey icon={VisibilityLineIcon} className="mb-1" />
          <p className="font-semibold">{t("visits.emptyTitle")}</p>
          <p className="text-muted-foreground max-w-xs text-sm text-pretty">
            {t("visits.emptyHint")}
          </p>
        </div>
      ) : (
        <ul className="space-y-2.5">
          {rows.map((row) => (
            <SourceRow key={row.source} max={max} source={row.source} visits={row.visits} />
          ))}
        </ul>
      )}
    </DashboardSectionCard>
  );
};
