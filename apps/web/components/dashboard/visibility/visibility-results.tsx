"use client";

import type { ComponentType } from "react";

import { Facebook, Link, Mail, MapPin, MessageCircle, MessageSquare, QrCode } from "lucide-react";
import { useTranslations } from "next-intl";

import type { AiVisibilityView } from "@louez/api/contracts/ai-visibility";
import {
  VISIT_SOURCES,
  type VisibilityView,
  type VisitSource,
} from "@louez/api/contracts/visibility";
import { cn } from "@louez/utils";

import { LIST_TABLE_FRAME } from "@/components/dashboard/shared/list-toolbar";

const SOURCE_ICONS: Record<VisitSource, ComponentType<{ className?: string }>> = {
  whatsapp: MessageCircle,
  sms: MessageSquare,
  email: Mail,
  facebook: Facebook,
  copy: Link,
  qr: QrCode,
  google: MapPin,
};

/** One channel, a row of the frame: its icon, its name, its share of the visits as a bar, its count. */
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
    <li className="grid grid-cols-[1rem_minmax(5rem,8rem)_minmax(0,1fr)_2.5rem] items-center gap-l px-xl py-l text-body-m">
      <Icon aria-hidden className="text-muted-foreground size-4" />
      <span className="truncate">{t(`sources.${source}`)}</span>
      <span className="bg-muted h-1.5 overflow-hidden corner-full">
        <span
          className="bg-primary block h-full corner-full transition-[width] duration-500"
          style={{ width: max > 0 ? `${(visits / max) * 100}%` : "0%" }}
        />
      </span>
      <span className="text-right font-medium tabular-nums">{visits}</span>
    </li>
  );
};

/** A figure over its label: the label comes first in the markup, as a list wants it. */
const Figure = ({ value, label }: { value: number; label: string }) => (
  <div className="flex min-w-0 flex-col-reverse">
    <dt className="text-muted-foreground text-body-s">{label}</dt>
    <dd className="text-body-xxl font-heavy tabular-nums">{value}</dd>
  </div>
);

interface VisibilityResultsProps {
  visits: VisibilityView["visits"];
  /** The AI assistants' side, null for a store without « Être trouvé par les IA ». */
  aiView: AiVisibilityView | null;
  className?: string;
}

/**
 * What the page's actions brought over 28 days, at its head: a line of
 * figures (the shares' visits, then the AI assistants' visits and bookings).
 * The channels' detail only shows once there are visits; before, one line
 * says where they will be counted.
 */
export const VisibilityResults = ({ visits, aiView, className }: VisibilityResultsProps) => {
  const t = useTranslations("dashboard.visibility");
  const rows = [...visits.bySource]
    .filter((row) => VISIT_SOURCES.includes(row.source) && row.visits > 0)
    .sort((a, b) => b.visits - a.visits);
  const max = Math.max(0, ...rows.map((row) => row.visits));
  const isEmpty = visits.total === 0 && (!aiView || aiView.visits.total === 0);

  return (
    <section className={cn("min-w-0 space-y-l", className)}>
      <div className="flex items-baseline justify-between gap-m">
        <h2 className="text-body-l font-medium">{t("results.title")}</h2>
        <span className="text-muted-foreground shrink-0 text-body-m">{t("visits.period")}</span>
      </div>
      <dl className="flex flex-wrap gap-x-[calc(var(--space-xxl)*1.5)] gap-y-l">
        <Figure label={t("results.visits")} value={visits.total} />
        {aiView && (
          <>
            <Figure label={t("results.aiVisits")} value={aiView.visits.total} />
            <Figure label={t("results.aiBookings")} value={aiView.bookings.total} />
          </>
        )}
      </dl>
      {isEmpty ? (
        <p className="text-muted-foreground text-body-m text-pretty">{t("results.empty")}</p>
      ) : rows.length > 0 ? (
        <ul className={cn(LIST_TABLE_FRAME, "divide-border/70 divide-y")}>
          {rows.map((row) => (
            <SourceRow key={row.source} max={max} source={row.source} visits={row.visits} />
          ))}
        </ul>
      ) : null}
    </section>
  );
};
