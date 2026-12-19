"use client";

import { useState } from "react";

import { Chip } from "@louez/ui/components/chip";

import { DesignSystemGroup } from "./design-system-group";
import { DesignSystemSpecimen } from "./design-system-specimen";

const CATEGORIES = ["Vélos", "Nautique", "Équipement", "Enfants"] as const;

export const ChipDemo = () => {
  const [selected, setSelected] = useState<string>("Nautique");
  const [filters, setFilters] = useState(["Disponible ce week-end", "Moins de 40 €", "Kayak"]);

  return (
    <DesignSystemGroup
      id="composants-chip"
      title="Chip"
      note="Un choix dans une rangée de choix : catégorie, filtre, facette appliquée. Le consommateur donne l'élément (button, lien) et son état (aria-pressed, aria-current) ; selected ne fait que peindre."
    >
      {(["default", "sm"] as const).map((size) => (
        <DesignSystemSpecimen key={size} label={`size="${size}" : sélectionnable (aria-pressed)`}>
          {CATEGORIES.map((category) => (
            <Chip
              key={category}
              size={size}
              selected={selected === category}
              render={<button type="button" />}
              aria-pressed={selected === category}
              onClick={() => setSelected(category)}
            >
              {category}
            </Chip>
          ))}
        </DesignSystemSpecimen>
      ))}

      <DesignSystemSpecimen label="removable : filtres appliqués, le × retire le choix">
        {filters.map((filter) => (
          <Chip
            key={filter}
            removable
            removeLabel={`Retirer le filtre ${filter}`}
            render={<button type="button" />}
            onClick={() => setFilters((current) => current.filter((item) => item !== filter))}
          >
            {filter}
          </Chip>
        ))}
        <Chip size="sm" removable selected aria-pressed render={<button type="button" />}>
          Sélectionné
        </Chip>
        {filters.length === 0 && (
          <Chip
            render={<button type="button" />}
            onClick={() => setFilters(["Disponible ce week-end", "Moins de 40 €", "Kayak"])}
          >
            Remettre les filtres
          </Chip>
        )}
        <Chip>Statique (span)</Chip>
      </DesignSystemSpecimen>
    </DesignSystemGroup>
  );
};
