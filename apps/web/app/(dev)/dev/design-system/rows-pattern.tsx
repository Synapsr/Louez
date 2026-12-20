"use client";

import { useState } from "react";

import { CalendarCheck, Euro, Undo2 } from "lucide-react";

import { Button, Input, Switch } from "@louez/ui";
import { IconTile } from "@louez/ui/components/icon-tile";
import { List } from "@louez/ui/components/list";

import { SettingsRow, SettingsSection } from "@/components/dashboard/settings-section";
import { DashboardListRow } from "@/components/dashboard/shared/dashboard-list-row";

import { DesignSystemGroup } from "./design-system-group";
import { FIXTURE_RESERVATIONS } from "./design-system.fixtures";

const ROW_ICONS = [CalendarCheck, Euro, Undo2] as const;

export const RowsPattern = () => {
  const [instantBooking, setInstantBooking] = useState(true);
  const [reminder, setReminder] = useState(false);

  return (
    <DesignSystemGroup
      id="motifs-lignes"
      title="Lignes et réglages"
      note="DashboardListRow (la ligne des listes du tableau de bord, un ListItem interactif rendu en lien, chevron toujours visible) ; SettingsSection et SettingsRow (une carte, ses réglages en lignes séparées par des filets, la commande à droite ou dessous selon la largeur de la carte)."
    >
      <div className="bg-card shadow-card corner-l p-s">
        <List render={<div />}>
          {FIXTURE_RESERVATIONS.slice(0, 3).map((reservation, index) => {
            const Icon = ROW_ICONS[index];
            return (
              <DashboardListRow
                key={reservation.id}
                href="#motifs-lignes"
                leading={
                  <IconTile size="sm">
                    <Icon />
                  </IconTile>
                }
                title={reservation.customer}
                subtitle={`${reservation.product} · ${reservation.period}`}
                meta={reservation.amount}
              />
            );
          })}
        </List>
      </div>

      <div className="grid gap-l lg:grid-cols-2">
        <SettingsSection
          title="Réservations"
          description="Comment vos clients réservent en ligne."
          action={
            <Button size="sm" variant="outline">
              Aperçu
            </Button>
          }
        >
          <SettingsRow
            layout="inline"
            label="Réservation instantanée"
            description="Confirmée sans votre validation quand le stock suit."
            control={
              <Switch
                checked={instantBooking}
                onCheckedChange={setInstantBooking}
                aria-label="Réservation instantanée"
              />
            }
          />
          <SettingsRow
            layout="inline"
            label="Rappel la veille"
            description="Un e-mail au client la veille du retrait."
            control={
              <Switch
                checked={reminder}
                onCheckedChange={setReminder}
                aria-label="Rappel la veille"
              />
            }
          />
          <SettingsRow
            htmlFor="ds-settings-buffer"
            label="Délai entre deux locations"
            description="Le temps de contrôler et de nettoyer le matériel."
            control={<Input id="ds-settings-buffer" defaultValue="2 heures" />}
          />
        </SettingsSection>

        <SettingsSection
          title="Outils avancés (collapsible)"
          description="Une carte repliée sous son titre, pour les pages d'outils indépendants."
          collapsible
        >
          <SettingsRow
            layout="stack"
            label="Webhook"
            description="Une requête à chaque nouvelle réservation."
            control={<Input aria-label="URL du webhook" placeholder="https://" />}
          />
        </SettingsSection>
      </div>
    </DesignSystemGroup>
  );
};
