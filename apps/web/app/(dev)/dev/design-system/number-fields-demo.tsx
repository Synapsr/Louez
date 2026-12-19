"use client";

import { useState } from "react";

import { InputDuration, InputPrice, InputQuantity, Label } from "@louez/ui";

import { DesignSystemGroup } from "./design-system-group";
import { DesignSystemSpecimen } from "./design-system-specimen";

type DurationUnit = "hour" | "day" | "week";

const DURATION_UNITS = [
  { value: "hour", label: "heures" },
  { value: "day", label: "jours" },
  { value: "week", label: "semaines" },
] satisfies { value: DurationUnit; label: string }[];

export const NumberFieldsDemo = () => {
  const [price, setPrice] = useState(45);
  const [quantity, setQuantity] = useState(2);
  const [duration, setDuration] = useState(3);
  const [unit, setUnit] = useState<DurationUnit>("day");
  const [cappedQuantity, setCappedQuantity] = useState(1);
  const [overMax, setOverMax] = useState<number | null>(null);
  const [liveDuration, setLiveDuration] = useState(2);
  const [liveUnit, setLiveUnit] = useState<DurationUnit>("hour");

  return (
    <DesignSystemGroup
      id="composants-champs-chiffres"
      title="InputPrice, InputQuantity, InputDuration"
      note="Les champs chiffrés du catalogue et des réservations."
    >
      <DesignSystemSpecimen
        label="InputPrice : valeur, vide, invalide, désactivé"
        className="grid items-end sm:grid-cols-2 xl:grid-cols-4"
      >
        <div className="flex flex-col gap-m">
          <Label>Prix par jour</Label>
          <InputPrice
            value={price}
            onValueCommitted={setPrice}
            suffix="€/j"
            ariaLabel="Prix par jour"
          />
        </div>
        <InputPrice
          value={0}
          onValueCommitted={setPrice}
          suffix="€"
          ariaLabel="Caution"
          placeholder="Caution"
          displayEmpty
        />
        <InputPrice
          value={12}
          onValueCommitted={setPrice}
          suffix="€"
          ariaLabel="Prix invalide"
          aria-invalid
        />
        <InputPrice
          value={25}
          onValueCommitted={setPrice}
          suffix="€"
          ariaLabel="Prix désactivé"
          disabled
        />
      </DesignSystemSpecimen>

      <DesignSystemSpecimen label="InputQuantity : split, split bare, field, désactivé">
        <InputQuantity
          value={quantity}
          onChange={setQuantity}
          min={0}
          max={6}
          ariaLabel="Quantité"
        />
        <InputQuantity
          value={quantity}
          onChange={setQuantity}
          min={0}
          max={6}
          editable
          bare
          ariaLabel="Quantité (bare)"
        />
        <InputQuantity
          value={quantity}
          onChange={setQuantity}
          min={0}
          max={6}
          editable
          variant="field"
          ariaLabel="Quantité (field)"
          className="w-36"
        />
        <InputQuantity value={1} onChange={setQuantity} disabled ariaLabel="Quantité désactivée" />
      </DesignSystemSpecimen>

      <DesignSystemSpecimen
        label="InputQuantity : max avec onOverMax (tapez 9), maxDigits, touch (44 px au doigt ; field l'a par défaut)"
        className="items-start"
      >
        <div className="flex flex-col gap-m">
          <Label htmlFor="ds-quantity-capped">Remorques enfant (3 en stock)</Label>
          <InputQuantity
            id="ds-quantity-capped"
            value={cappedQuantity}
            onChange={(next) => {
              setCappedQuantity(next);
              setOverMax(null);
            }}
            min={1}
            max={3}
            onOverMax={setOverMax}
            maxDigits={2}
            editable
            variant="field"
            ariaLabel="Remorques enfant"
            className="w-36"
          />
          <p className="text-muted-foreground text-body-s" aria-live="polite">
            {overMax !== null ? `${overMax} demandées, 3 disponibles.` : "max={3}, maxDigits={2}"}
          </p>
        </div>
        <InputQuantity
          value={quantity}
          onChange={setQuantity}
          min={0}
          max={null}
          touch
          ariaLabel="Quantité (split, touch)"
        />
      </DesignSystemSpecimen>

      <DesignSystemSpecimen
        label="InputDuration : durée minimale de location"
        className="grid items-end sm:grid-cols-2 xl:grid-cols-3"
      >
        <InputDuration
          value={duration}
          onValueCommitted={setDuration}
          unit={unit}
          onUnitChange={setUnit}
          units={DURATION_UNITS}
          ariaLabel="Durée minimale"
          unitAriaLabel="Unité de durée"
        />
        <InputDuration
          value={duration}
          onValueCommitted={setDuration}
          unit={unit}
          onUnitChange={setUnit}
          units={DURATION_UNITS}
          ariaLabel="Durée désactivée"
          disabled
        />
        <div className="flex flex-col gap-m">
          <Label htmlFor="ds-duration-live">{`Délai entre deux locations (commitOn="change")`}</Label>
          <InputDuration
            id="ds-duration-live"
            value={liveDuration}
            onValueCommitted={setLiveDuration}
            unit={liveUnit}
            onUnitChange={setLiveUnit}
            units={DURATION_UNITS}
            commitOn="change"
            ariaLabel="Délai entre deux locations"
            unitAriaLabel="Unité du délai"
          />
          <p className="text-muted-foreground text-body-s tabular-nums">
            Valeur du parent à chaque frappe : {liveDuration}
          </p>
        </div>
      </DesignSystemSpecimen>
    </DesignSystemGroup>
  );
};
