"use client";

import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { ReservationFold } from "@/app/(dashboard)/dashboard/reservations/new/components/new-reservation-section";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@louez/ui";

import { useStoreHasPermission } from "@/contexts/store-context";
import { partnersQueries } from "@/lib/queries/partners.queries";

import { PartnersReadOnlyNotice } from "./partners-read-only-notice";

const NO_PARTNER = "none";

interface NewReservationPartnerCardProps {
  partnerId: string | null;
  onChange: (partnerId: string | null) => void;
  /** The fold opened (analytics). */
  onOpen?: () => void;
}

/**
 * A reservation made by hand for a customer a partner sent (by phone, at the
 * counter): credited to that partner once created. Folded at the foot of the
 * new reservation's page (rarely used), the partner chosen said beside its
 * title. Not shown for a store without active partners.
 */
export const NewReservationPartnerCard = ({
  partnerId,
  onChange,
  onOpen,
}: NewReservationPartnerCardProps) => {
  const t = useTranslations("dashboard.partners.newReservation");
  const canManage = useStoreHasPermission("manage_settings");
  const { data } = useQuery(partnersQueries.list());
  const options = (data?.partners ?? []).filter((partner) => !partner.archived);
  if (options.length === 0) return null;

  const items: Record<string, string> = {
    [NO_PARTNER]: t("none"),
    ...Object.fromEntries(options.map((partner) => [partner.id, partner.name])),
  };

  return (
    <ReservationFold
      id="section-partner"
      title={t("title")}
      summary={partnerId ? items[partnerId] : undefined}
      description={t("description")}
      attr="reservation-section-partner"
      onOpenChange={(open) => {
        if (open) onOpen?.();
      }}
    >
      <div className="space-y-l">
        <Select
          items={items}
          value={partnerId ?? NO_PARTNER}
          onValueChange={(value) => onChange(!value || value === NO_PARTNER ? null : value)}
        >
          <SelectTrigger
            aria-label={t("title")}
            className="w-full sm:max-w-72"
            disabled={!canManage}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_PARTNER}>{t("none")}</SelectItem>
            {options.map((partner) => (
              <SelectItem key={partner.id} value={partner.id}>
                {partner.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {!canManage && <PartnersReadOnlyNotice />}
      </div>
    </ReservationFold>
  );
};
