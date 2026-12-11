"use client";

import { useTranslations } from "next-intl";

import { Badge, Card, CardPanel } from "@louez/ui";
import { cn } from "@louez/utils";

import { PaymentStatusBadge } from "@/app/(dashboard)/dashboard/reservations/[id]/payment-status-badge";
import {
  STATUS_CLASSES,
  STATUS_CONFIG,
} from "@/app/(dashboard)/dashboard/reservations/reservations-utils";
import { ContractSignatureBadge } from "@/components/dashboard/contract-signature-badge";
import { getStatusDotClass } from "@/components/dashboard/reservations-timeline/timeline-reservation-bar";

import { DesignSystemGroup } from "./design-system-group";
import { DesignSystemSpecimen } from "./design-system-specimen";
import { FIXTURE_STATUSES } from "./design-system.fixtures";

const SIGNED_AT = new Date(2026, 11, 8, 10, 42);

/** Each money state the payment badge knows, as amounts in euros. */
const PAYMENT_CASES = [
  { id: "unpaid", rentalPaid: 0, depositCollected: 0, depositReturned: 0, status: "confirmed" },
  { id: "partial", rentalPaid: 50, depositCollected: 0, depositReturned: 0, status: "confirmed" },
  {
    id: "deposit-to-collect",
    rentalPaid: 135,
    depositCollected: 0,
    depositReturned: 0,
    status: "ongoing",
  },
  {
    id: "deposit-to-return",
    rentalPaid: 135,
    depositCollected: 300,
    depositReturned: 0,
    status: "completed",
  },
  {
    id: "deposit-returned",
    rentalPaid: 135,
    depositCollected: 300,
    depositReturned: 300,
    status: "completed",
  },
] as const;

export const StatusPatterns = () => {
  const t = useTranslations("dashboard.reservations");

  return (
    <DesignSystemGroup
      id="motifs-etats"
      title="États de réservation"
      note="Le badge (STATUS_CONFIG), le liseré des cartes de la liste, la barre du calendrier et sa légende, le paiement et le contrat. Chaque spécimen reprend les classes de son fichier source."
    >
      <DesignSystemSpecimen label="Badge de statut (reservations-utils.ts)">
        {FIXTURE_STATUSES.map((status) => (
          <Badge key={status} variant={STATUS_CONFIG[status].badgeVariant}>
            {t(`status.${status}`)}
          </Badge>
        ))}
      </DesignSystemSpecimen>

      <DesignSystemSpecimen
        label="Liste en cartes (reservations-card-view.tsx) : Card edge-l-l + STATUS_CLASSES.border"
        className="grid sm:grid-cols-2 xl:grid-cols-4"
      >
        {FIXTURE_STATUSES.map((status) => (
          <Card
            key={status}
            className={cn(
              "edge-l-l",
              STATUS_CLASSES[status].border,
              status === "pending" && "overflow-hidden",
            )}
          >
            {/* As the list does: a request also gets a thin inner edge. */}
            {status === "pending" && (
              <span
                aria-hidden
                className="bg-reservation-pending absolute inset-y-0 left-0 w-[3px]"
              />
            )}
            <CardPanel className="space-y-s p-l">
              <p className="font-data text-body-m font-heavy">#R-2412</p>
              <Badge variant={STATUS_CONFIG[status].badgeVariant}>{t(`status.${status}`)}</Badge>
            </CardPanel>
          </Card>
        ))}
      </DesignSystemSpecimen>

      <DesignSystemSpecimen
        label="Calendrier (timeline-reservation-bar.tsx) : barre douce + texte, point plein de la légende (getStatusDotClass)"
        className="grid sm:grid-cols-2 xl:grid-cols-4"
      >
        {FIXTURE_STATUSES.map((status) => (
          <div key={status} className="space-y-s">
            {/* BAR_COLORS is private: its soft ground and text are STATUS_CLASSES' own. */}
            <div
              className={cn(
                "flex h-7 items-center corner-s px-m text-body-s font-medium",
                "shadow-[0_0_0.5px_0.5px_currentColor] dark:shadow-[0_0_1px_0px_currentColor]",
                STATUS_CLASSES[status].background,
                STATUS_CLASSES[status].text,
              )}
            >
              <span className="truncate">Maëlle Le Gall · 135,00 €</span>
            </div>
            <p className="flex items-center gap-m text-body-s">
              <span className={cn("size-2 shrink-0 corner-full", getStatusDotClass(status))} />
              {t(`status.${status}`)}
            </p>
          </div>
        ))}
      </DesignSystemSpecimen>

      <DesignSystemSpecimen label="PaymentStatusBadge, ContractSignatureBadge">
        {PAYMENT_CASES.map((paymentCase) => (
          <PaymentStatusBadge
            key={paymentCase.id}
            rentalAmount={135}
            rentalPaid={paymentCase.rentalPaid}
            depositAmount={300}
            depositCollected={paymentCase.depositCollected}
            depositReturned={paymentCase.depositReturned}
            status={paymentCase.status}
            currency="EUR"
          />
        ))}
        <ContractSignatureBadge signedAt={SIGNED_AT} signatureMethod="checkout" />
        <ContractSignatureBadge signedAt={null} />
      </DesignSystemSpecimen>
    </DesignSystemGroup>
  );
};
