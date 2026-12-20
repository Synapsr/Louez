"use client";

import { CalendarCheck, Euro, Package, Truck, Users } from "lucide-react";

import { Button } from "@louez/ui";

import type { DashboardAccent } from "@/components/dashboard/shared/dashboard-accent";
import { ChecklistCard, ChecklistRow } from "@/components/dashboard/shared/checklist-card";
import { DashboardIconTile } from "@/components/dashboard/shared/dashboard-icon-tile";
import { DashboardSectionCard } from "@/components/dashboard/shared/dashboard-section-card";
import { DashboardStatCard } from "@/components/dashboard/shared/dashboard-stat-card";
import { UserAvatar } from "@/components/dashboard/shared/user-avatar";

import { DesignSystemGroup } from "./design-system-group";
import { DesignSystemSpecimen } from "./design-system-specimen";
import { FIXTURE_CUSTOMERS, FIXTURE_RESERVATIONS } from "./design-system.fixtures";

const ACCENTS = [
  "neutral",
  "primary",
  "success",
  "progress",
  "pending",
  "submitted",
  "review",
  "failed",
  "ai",
] as const satisfies readonly DashboardAccent[];

const CHECKLIST = [
  {
    id: "product",
    icon: Package,
    status: "done",
    title: "Ajouter un produit",
    description: "Vélo électrique Moustache",
  },
  {
    id: "delivery",
    icon: Truck,
    status: "skipped",
    title: "Proposer la livraison",
    description: "Mis de côté",
  },
  {
    id: "payments",
    icon: Euro,
    status: "todo",
    title: "Activer les paiements en ligne",
    description: "Acomptes et cautions",
  },
] as const;

export const DashboardTilesPattern = () => (
  <DesignSystemGroup
    id="motifs-tableau"
    title="Tableau de bord"
    note="Tuiles d'icône par accent, cartes de chiffres et de section, liste de mise en route, avatars Ciel."
  >
    <DesignSystemSpecimen label="DashboardIconTile : accents (md, sm)">
      {ACCENTS.map((accent) => (
        <div key={accent} className="flex flex-col items-center gap-s">
          <div className="flex items-center gap-s">
            <DashboardIconTile icon={CalendarCheck} accent={accent} />
            <DashboardIconTile icon={CalendarCheck} accent={accent} size="sm" />
          </div>
          <span className="text-muted-foreground font-data text-body-xs">{accent}</span>
        </div>
      ))}
    </DesignSystemSpecimen>

    <div className="grid gap-l sm:grid-cols-2 xl:grid-cols-3">
      <DashboardStatCard
        title="Chiffre d'affaires"
        value="4 820 €"
        icon={Euro}
        accent="success"
        trend={12.4}
        subtitle="Décembre"
      />
      <DashboardStatCard
        title="Réservations"
        value="38"
        icon={CalendarCheck}
        accent="progress"
        trend={-4.1}
        badge="+3 aujourd'hui"
      />
      <DashboardStatCard title="Clients" value="212" icon={Users} subtitle="dont 9 nouveaux" />
    </div>

    <div className="grid gap-l lg:grid-cols-2">
      <DashboardSectionCard
        title="Retraits du jour"
        description="Samedi 13 décembre"
        icon={CalendarCheck}
        accent="pending"
        action={
          <Button size="sm" variant="outline">
            Planning
          </Button>
        }
      >
        <ul className="space-y-m text-body-m">
          {FIXTURE_RESERVATIONS.slice(0, 3).map((reservation) => (
            <li key={reservation.id} className="flex justify-between gap-l">
              <span>{reservation.customer}</span>
              <span className="text-muted-foreground">{reservation.product}</span>
            </li>
          ))}
        </ul>
      </DashboardSectionCard>

      <ChecklistCard heading="Mise en route" done={1} total={CHECKLIST.length}>
        {CHECKLIST.map((item, index) => (
          <ChecklistRow
            key={item.id}
            icon={item.icon}
            status={item.status}
            title={item.title}
            description={item.description}
            isFirst={index === 0}
            isLast={index === CHECKLIST.length - 1}
            srPrefix={`${index + 1}.`}
            action={item.status === "todo" ? <Button size="sm">Commencer</Button> : undefined}
          />
        ))}
      </ChecklistCard>
    </div>

    <DesignSystemSpecimen label="UserAvatar : un fragment de Ciel par identifiant, ou la photo">
      {FIXTURE_CUSTOMERS.map((customer) => (
        <UserAvatar key={customer.id} seed={customer.id} size={40} />
      ))}
      <UserAvatar seed="teo" src="/images/founders/teo.webp" size={40} />
    </DesignSystemSpecimen>
  </DesignSystemGroup>
);
