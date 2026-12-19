import { Bike, Store, Truck } from "lucide-react";

import {
  RadioCard,
  RadioCardAside,
  RadioCardContent,
  RadioCardDescription,
  RadioCardGroup,
  RadioCardIcon,
  RadioCardTitle,
} from "@louez/ui/components/radio-card";

import { DesignSystemGroup } from "./design-system-group";
import { DesignSystemSpecimen } from "./design-system-specimen";

const PACKS = [
  { value: "100", title: "100 SMS", price: "9,00 €" },
  { value: "500", title: "500 SMS", price: "39,00 €" },
  { value: "1000", title: "1 000 SMS", price: "69,00 €" },
] as const;

const DURATIONS = ["1 h", "Demi-journée", "Journée", "Week-end", "Semaine"] as const;

export const RadioCardDemo = () => (
  <DesignSystemGroup
    id="composants-radio-card"
    title="RadioCardGroup, RadioCard"
    note="Un choix dessiné en carte : un radio d'un groupe, la carte entière son libellé, nommé par son titre et décrit par sa description. Les flèches déplacent le choix. density : card, row, pill ; columns : 1, 2, 3 (card et row)."
  >
    <DesignSystemSpecimen
      label={`density="card" columns={2}, avec RadioCardIcon : l'icône en tête, le radio au bout, sur la ligne du titre ; une carte désactivée`}
      className="block"
    >
      <RadioCardGroup defaultValue="store" columns={2} aria-label="Mode de retrait">
        <RadioCard value="store">
          <RadioCardIcon>
            <Store />
          </RadioCardIcon>
          <RadioCardContent>
            <RadioCardTitle>Retrait en boutique</RadioCardTitle>
            <RadioCardDescription>Le client vient chercher le matériel.</RadioCardDescription>
          </RadioCardContent>
        </RadioCard>
        <RadioCard value="delivery">
          <RadioCardIcon>
            <Truck />
          </RadioCardIcon>
          <RadioCardContent>
            <RadioCardTitle>Livraison</RadioCardTitle>
            <RadioCardDescription>Vous livrez à l'adresse du client.</RadioCardDescription>
          </RadioCardContent>
        </RadioCard>
        <RadioCard value="locker" disabled>
          <RadioCardIcon>
            <Bike />
          </RadioCardIcon>
          <RadioCardContent>
            <RadioCardTitle>Consigne</RadioCardTitle>
            <RadioCardDescription>Bientôt : un casier en libre-service.</RadioCardDescription>
          </RadioCardContent>
        </RadioCard>
      </RadioCardGroup>
    </DesignSystemSpecimen>

    <DesignSystemSpecimen
      label='density="card" sans icône : le radio en tête, centré sur la hauteur de la carte'
      className="block"
    >
      <RadioCardGroup defaultValue="keep" columns={2} aria-label="Après la suppression">
        <RadioCard value="keep">
          <RadioCardContent>
            <RadioCardTitle>Garder les réservations</RadioCardTitle>
            <RadioCardDescription>
              Elles restent dans l'historique de la boutique.
            </RadioCardDescription>
          </RadioCardContent>
        </RadioCard>
        <RadioCard value="erase">
          <RadioCardContent>
            <RadioCardTitle>Tout effacer</RadioCardTitle>
            <RadioCardDescription>Réservations, clients et paiements.</RadioCardDescription>
          </RadioCardContent>
        </RadioCard>
      </RadioCardGroup>
    </DesignSystemSpecimen>

    <DesignSystemSpecimen label='density="row" : une ligne, un prix en aside' className="block">
      <RadioCardGroup density="row" defaultValue="500" aria-label="Pack de SMS">
        {PACKS.map((pack) => (
          <RadioCard key={pack.value} value={pack.value}>
            <RadioCardContent>
              <RadioCardTitle>{pack.title}</RadioCardTitle>
            </RadioCardContent>
            <RadioCardAside>{pack.price}</RadioCardAside>
          </RadioCard>
        ))}
      </RadioCardGroup>
    </DesignSystemSpecimen>

    <DesignSystemSpecimen
      label='density="pill" : radio caché, la pilule cochée pleine'
      className="block"
    >
      <RadioCardGroup density="pill" defaultValue="Journée" aria-label="Durée">
        {DURATIONS.map((duration) => (
          <RadioCard key={duration} value={duration} disabled={duration === "1 h"}>
            {duration}
          </RadioCard>
        ))}
      </RadioCardGroup>
    </DesignSystemSpecimen>
  </DesignSystemGroup>
);
