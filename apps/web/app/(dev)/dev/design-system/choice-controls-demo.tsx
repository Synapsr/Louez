import { Bike, Sailboat, Shirt } from "lucide-react";

import {
  Button,
  Checkbox,
  DisabledControlsProvider,
  Label,
  Radio,
  RadioGroup,
  Slider,
  Switch,
  Toggle,
  ToggleGroup,
  ToggleGroupItem,
  ToggleGroupSeparator,
} from "@louez/ui";

import { DesignSystemGroup } from "./design-system-group";
import { DesignSystemSpecimen } from "./design-system-specimen";

const TOGGLE_SIZES = ["sm", "default", "lg"] as const;
const TOGGLE_VARIANTS = ["default", "outline", "segmented"] as const;

export const ChoiceControlsDemo = () => (
  <DesignSystemGroup
    title="Checkbox, RadioGroup, Switch, Toggle, ToggleGroup, Slider"
    id="composants-controles"
    note="Coché, partiel, désactivé, invalide ; Toggle et ToggleGroup en default, outline et segmented (le puits et le segment blanc dans toutes les portées), trois tailles."
  >
    <DesignSystemSpecimen label="Checkbox" className="gap-xxl">
      <Label>
        <Checkbox />
        Livraison à domicile
      </Label>
      <Label>
        <Checkbox defaultChecked />
        Caution demandée
      </Label>
      <Label>
        <Checkbox indeterminate />
        Tous les vélos
      </Label>
      <Label>
        <Checkbox disabled />
        Désactivé
      </Label>
      <Label>
        <Checkbox disabled defaultChecked />
        Coché désactivé
      </Label>
      <Label>
        <Checkbox aria-invalid />
        J'accepte les conditions de location
      </Label>
    </DesignSystemSpecimen>

    <DesignSystemSpecimen label="RadioGroup" className="gap-xxl">
      <RadioGroup defaultValue="store" aria-label="Mode de retrait" className="flex-row gap-xxl">
        <Label>
          <Radio value="store" />
          Retrait en boutique
        </Label>
        <Label>
          <Radio value="delivery" />
          Livraison
        </Label>
        <Label>
          <Radio value="locker" disabled />
          Consigne (bientôt)
        </Label>
      </RadioGroup>
    </DesignSystemSpecimen>

    <DesignSystemSpecimen label="Switch" className="gap-xxl">
      <Label>
        <Switch />
        Réservation instantanée
      </Label>
      <Label>
        <Switch defaultChecked />
        Rappel la veille
      </Label>
      <Label>
        <Switch disabled />
        Désactivé
      </Label>
      <Label>
        <Switch disabled defaultChecked />
        Activé, verrouillé
      </Label>
    </DesignSystemSpecimen>

    {TOGGLE_VARIANTS.map((variant) => (
      <DesignSystemSpecimen key={variant} label={`Toggle et ToggleGroup variant="${variant}"`}>
        {TOGGLE_SIZES.map((size) => (
          <Toggle
            key={size}
            variant={variant}
            size={size}
            aria-label={`Vélos (${size})`}
            defaultPressed={size === "default"}
          >
            <Bike />
            Vélos
          </Toggle>
        ))}
        <Toggle variant={variant} disabled aria-label="Désactivé">
          <Shirt />
        </Toggle>
        <ToggleGroup variant={variant} defaultValue={["water"]} aria-label="Catégorie">
          <ToggleGroupItem value="bike" aria-label="Vélos">
            <Bike />
          </ToggleGroupItem>
          <ToggleGroupSeparator />
          <ToggleGroupItem value="water" aria-label="Nautique">
            <Sailboat />
          </ToggleGroupItem>
          <ToggleGroupSeparator />
          <ToggleGroupItem value="gear" aria-label="Équipement">
            <Shirt />
          </ToggleGroupItem>
        </ToggleGroup>
      </DesignSystemSpecimen>
    ))}

    <DesignSystemSpecimen
      label="Slider : une valeur, une plage, désactivé"
      className="grid sm:grid-cols-3"
    >
      <Slider defaultValue={40} aria-label="Remise" />
      <Slider defaultValue={[20, 80]} aria-label="Fourchette de prix" />
      <Slider defaultValue={60} disabled aria-label="Désactivé" />
    </DesignSystemSpecimen>

    <DesignSystemSpecimen label="DisabledControlsProvider : une section en lecture seule (rôle sans droit d'écriture)">
      <DisabledControlsProvider disabled>
        <Label>
          <Switch defaultChecked />
          Réservation instantanée
        </Label>
        <Slider defaultValue={30} aria-label="Remise verrouillée" className="w-40" />
        <Button>Enregistrer</Button>
      </DisabledControlsProvider>
    </DesignSystemSpecimen>
  </DesignSystemGroup>
);
