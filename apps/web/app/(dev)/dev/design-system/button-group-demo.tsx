import { ChevronDown, ChevronLeft, ChevronRight, Plus } from "lucide-react";

import { Button } from "@louez/ui";
import { ButtonGroup, ButtonGroupSeparator } from "@louez/ui/components/button-group";

import { DesignSystemGroup } from "./design-system-group";
import { DesignSystemSpecimen } from "./design-system-specimen";

export const ButtonGroupDemo = () => (
  <DesignSystemGroup
    id="composants-button-group"
    title="ButtonGroup"
    note="Des boutons joints en un seul contrôle (role=group) : le groupe équerre les coins intérieurs et retire le trait doublé, chaque Button garde sa variante et sa hauteur. Donnez la même taille à chaque moitié."
  >
    <DesignSystemSpecimen label='orientation="horizontal" : paire outline, période, bouton scindé'>
      <ButtonGroup aria-label="Vue du planning">
        <Button variant="outline">Jour</Button>
        <Button variant="outline">Semaine</Button>
        <Button variant="outline">Mois</Button>
      </ButtonGroup>
      <ButtonGroup aria-label="Période">
        <Button variant="outline" size="icon" aria-label="Semaine précédente">
          <ChevronLeft />
        </Button>
        <Button variant="outline">Aujourd'hui</Button>
        <Button variant="outline" size="icon" aria-label="Semaine suivante">
          <ChevronRight />
        </Button>
      </ButtonGroup>
      <ButtonGroup aria-label="Nouvelle réservation">
        <Button>
          <Plus data-slot="icon" />
          Nouvelle réservation
        </Button>
        <ButtonGroupSeparator />
        <Button size="icon" aria-label="Autres créations">
          <ChevronDown />
        </Button>
      </ButtonGroup>
    </DesignSystemSpecimen>

    <DesignSystemSpecimen label='orientation="vertical" ; bouton scindé lg (moitié chevron en icon-lg, 40 px en Lagon)'>
      <ButtonGroup orientation="vertical" aria-label="Exporter">
        <Button variant="outline">Exporter en CSV</Button>
        <Button variant="outline">Exporter en PDF</Button>
        <Button variant="outline">Imprimer</Button>
      </ButtonGroup>
      <ButtonGroup aria-label="Encaisser">
        <Button size="lg">Encaisser 135,00 €</Button>
        <ButtonGroupSeparator />
        <Button size="icon-lg" aria-label="Autres moyens de paiement">
          <ChevronDown />
        </Button>
      </ButtonGroup>
    </DesignSystemSpecimen>
  </DesignSystemGroup>
);
