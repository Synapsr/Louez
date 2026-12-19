import { CalendarDays, LayoutGrid, List } from "lucide-react";

import { SegmentedControl, SegmentedControlItem } from "@louez/ui/components/segmented-control";

import { DesignSystemGroup } from "./design-system-group";
import { DesignSystemSpecimen } from "./design-system-specimen";

export const SegmentedControlDemo = () => (
  <DesignSystemGroup
    id="composants-segmented-control"
    title="SegmentedControl, SegmentedControlItem"
    note="Un groupe de radios dessiné en bande : un puits, le segment choisi blanc. Les flèches déplacent le choix. size : default, sm ; fullWidth partage la largeur ; count ajoute un compteur."
  >
    {(["default", "sm"] as const).map((size) => (
      <DesignSystemSpecimen
        key={size}
        label={`size="${size}" : texte, icônes, compteur, désactivé`}
      >
        <SegmentedControl size={size} defaultValue="week" aria-label={`Période (${size})`}>
          <SegmentedControlItem value="day">Jour</SegmentedControlItem>
          <SegmentedControlItem value="week">Semaine</SegmentedControlItem>
          <SegmentedControlItem value="month">Mois</SegmentedControlItem>
          <SegmentedControlItem value="year" disabled>
            Année
          </SegmentedControlItem>
        </SegmentedControl>
        <SegmentedControl size={size} defaultValue="grid" aria-label={`Affichage (${size})`}>
          <SegmentedControlItem value="list">
            <List />
            Liste
          </SegmentedControlItem>
          <SegmentedControlItem value="grid">
            <LayoutGrid />
            Grille
          </SegmentedControlItem>
          <SegmentedControlItem value="calendar">
            <CalendarDays />
            Calendrier
          </SegmentedControlItem>
        </SegmentedControl>
        <SegmentedControl size={size} defaultValue="pending" aria-label={`Filtre (${size})`}>
          <SegmentedControlItem value="pending" count={4}>
            À traiter
          </SegmentedControlItem>
          <SegmentedControlItem value="done" count={128}>
            Traitées
          </SegmentedControlItem>
        </SegmentedControl>
      </DesignSystemSpecimen>
    ))}

    <DesignSystemSpecimen label="fullWidth" className="block">
      <SegmentedControl fullWidth defaultValue="email" aria-label="Canal">
        <SegmentedControlItem value="email">E-mail</SegmentedControlItem>
        <SegmentedControlItem value="sms">SMS</SegmentedControlItem>
        <SegmentedControlItem value="whatsapp">
          WhatsApp, un libellé qui tronque
        </SegmentedControlItem>
      </SegmentedControl>
    </DesignSystemSpecimen>
  </DesignSystemGroup>
);
