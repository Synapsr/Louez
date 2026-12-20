import { Euro } from "lucide-react";

import { Badge, Card, CardPanel } from "@louez/ui";
import { IconTile } from "@louez/ui/components/icon-tile";
import {
  Stat,
  StatAside,
  StatDescription,
  StatHeader,
  StatLabel,
  StatMeta,
  StatValue,
} from "@louez/ui/components/stat";

import { DesignSystemGroup } from "./design-system-group";

const TONES = [
  { tone: "default", label: "Chiffre d'affaires", value: "4 820 €", description: "Décembre" },
  { tone: "success", label: "Cautions rendues", value: "12", description: "Cette semaine" },
  { tone: "warning", label: "Retours en retard", value: "2", description: "Depuis hier" },
  { tone: "error", label: "Paiements refusés", value: "1", description: "À relancer" },
  { tone: "info", label: "Demandes à traiter", value: "5", description: "Depuis ce matin" },
] as const;

export const StatDemo = () => (
  <DesignSystemGroup
    id="composants-stat"
    title="Stat"
    note="Un chiffre et son libellé ; la surface est celle de l'appelant (Card, cellule). tone ne colore que la valeur ; density=compact réduit la valeur d'un pas. DashboardStatCard est posé dessus (voir « Tableau de bord »)."
  >
    <div className="grid gap-l sm:grid-cols-2 xl:grid-cols-3">
      <Card>
        <CardPanel>
          <Stat>
            <StatHeader>
              <StatLabel>Chiffre d'affaires</StatLabel>
              <StatAside>
                <IconTile size="sm" tone="success">
                  <Euro />
                </IconTile>
              </StatAside>
            </StatHeader>
            <StatMeta>
              <StatValue>4 820 €</StatValue>
              <Badge variant="success" size="sm">
                +12,4 %
              </Badge>
            </StatMeta>
            <StatDescription>Décembre, par rapport à novembre</StatDescription>
          </Stat>
        </CardPanel>
      </Card>
      {TONES.map(({ tone, label, value, description }) => (
        <Card key={tone} density="compact">
          <CardPanel>
            <Stat density="compact" tone={tone}>
              <StatHeader>
                <StatLabel>{label}</StatLabel>
              </StatHeader>
              <StatValue>{value}</StatValue>
              <StatDescription>{`${description} · tone="${tone}", compact`}</StatDescription>
            </Stat>
          </CardPanel>
        </Card>
      ))}
    </div>
  </DesignSystemGroup>
);
