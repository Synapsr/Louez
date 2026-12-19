"use client";

import { useState } from "react";

import { Button } from "@louez/ui";
import {
  ActionBar,
  ActionBarActions,
  ActionBarSeparator,
  ActionBarStatus,
} from "@louez/ui/components/action-bar";

import { DesignSystemGroup } from "./design-system-group";
import { DesignSystemSpecimen } from "./design-system-specimen";

const FILLER_LINES = Array.from({ length: 10 }, (_, index) => index + 1);

export const ActionBarDemo = () => {
  const [isFloatingOpen, setIsFloatingOpen] = useState(false);
  const [floatingTone, setFloatingTone] = useState<"default" | "inverse">("inverse");

  const openFloating = (tone: "default" | "inverse") => {
    setFloatingTone(tone);
    setIsFloatingOpen(true);
  };

  return (
    <DesignSystemGroup
      id="composants-action-bar"
      title="ActionBar"
      note="La barre d'action du bas : collée au bord (sticky, fixed) ou pilule flottante (floating). tone=inverse la passe à l'encre (action). Elle dégage la barre d'accueil des téléphones (safe-area). StickyActionBar, StepActions et FloatingSaveBar sont posés dessus."
    >
      {(["default", "inverse"] as const).map((tone) => (
        <DesignSystemSpecimen
          key={tone}
          label={`placement="sticky", tone="${tone}" : faites défiler la zone`}
          className="block p-zero"
        >
          <div className="h-56 overflow-y-auto corner-l">
            <div className="text-muted-foreground space-y-m px-xl py-l text-body-m">
              {FILLER_LINES.map((line) => (
                <p key={line}>Ligne {line} du formulaire.</p>
              ))}
            </div>
            <ActionBar tone={tone}>
              <ActionBarStatus>2 modifications non enregistrées</ActionBarStatus>
              <ActionBarActions>
                {/* No button variant for a secondary action on the ink yet (backlog). */}
                {tone === "default" && <Button variant="outline">Annuler</Button>}
                <Button variant={tone === "inverse" ? "inverse" : "default"}>Enregistrer</Button>
              </ActionBarActions>
            </ActionBar>
          </div>
        </DesignSystemSpecimen>
      ))}

      <DesignSystemSpecimen label='placement="floating" : la pilule au-dessus du contenu, en bas de la fenêtre'>
        <Button variant="outline" onClick={() => openFloating("default")}>
          Ouvrir (default)
        </Button>
        <Button variant="outline" onClick={() => openFloating("inverse")}>
          Ouvrir (inverse)
        </Button>
        {/* Mounted only while shown: a closed floating bar is moved out of sight, not removed. */}
        {isFloatingOpen && (
          <ActionBar
            placement="floating"
            tone={floatingTone}
            role="region"
            aria-label="Enregistrer"
          >
            <ActionBarStatus>Modifications non enregistrées</ActionBarStatus>
            <ActionBarSeparator />
            <ActionBarActions>
              {floatingTone === "default" && (
                <Button variant="outline" onClick={() => setIsFloatingOpen(false)}>
                  Annuler
                </Button>
              )}
              <Button
                variant={floatingTone === "inverse" ? "inverse" : "default"}
                onClick={() => setIsFloatingOpen(false)}
              >
                Enregistrer
              </Button>
            </ActionBarActions>
          </ActionBar>
        )}
      </DesignSystemSpecimen>
    </DesignSystemGroup>
  );
};
