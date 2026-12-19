"use client";

import { useState } from "react";

import { Button } from "@louez/ui";
import { CarouselDots } from "@louez/ui/components/carousel-dots";
import {
  StepList,
  StepListItem,
  StepListItemContent,
  StepListItemDescription,
  StepListItemTitle,
  StepMarker,
  type StepState,
} from "@louez/ui/components/step-marker";

import { DesignSystemGroup } from "./design-system-group";
import { DesignSystemSpecimen } from "./design-system-specimen";

const STEP_STATES = ["upcoming", "current", "done"] as const satisfies readonly StepState[];

const SETUP_STEPS = [
  { title: "Connecter Stripe", description: "Pour encaisser acomptes et cautions." },
  { title: "Vérifier votre identité", description: "Stripe demande une pièce d'identité." },
  { title: "Recevoir vos virements", description: "Chaque semaine, sur votre compte." },
] as const;

const SLIDES = 5;

const stateOf = (index: number, current: number): StepState =>
  index < current ? "done" : index === current ? "current" : "upcoming";

export const StepsDemo = () => {
  const [current, setCurrent] = useState(1);
  const [slide, setSlide] = useState(0);

  return (
    <DesignSystemGroup
      id="composants-etapes"
      title="StepMarker, StepList, CarouselDots"
      note="La puce numérotée d'une étape (à venir, en cours, faite : la coche remplace le chiffre, gardé pour les lecteurs d'écran) et la liste d'étapes qui la porte, reliées par un trait. CarouselDots dit où en est un carrousel ; interactifs avec onSelect."
    >
      <DesignSystemSpecimen label="StepMarker : state × size">
        {(["default", "sm"] as const).map((size) =>
          STEP_STATES.map((state) => (
            <div key={`${size}-${state}`} className="flex flex-col items-center gap-s">
              <StepMarker state={state} size={size}>
                2
              </StepMarker>
              <span className="text-muted-foreground font-data text-body-xs">
                {state} · {size}
              </span>
            </div>
          )),
        )}
      </DesignSystemSpecimen>

      <DesignSystemSpecimen
        label="StepList avec connector ; les boutons avancent d'une étape"
        className="block space-y-xl"
      >
        <StepList>
          {SETUP_STEPS.map((step, index) => (
            <StepListItem
              key={step.title}
              state={stateOf(index, current)}
              step={index + 1}
              connector={index < SETUP_STEPS.length - 1}
            >
              <StepListItemContent>
                <StepListItemTitle>{step.title}</StepListItemTitle>
                <StepListItemDescription>{step.description}</StepListItemDescription>
              </StepListItemContent>
            </StepListItem>
          ))}
        </StepList>
        <div className="flex gap-m">
          <Button
            variant="outline"
            size="sm"
            disabled={current === 0}
            onClick={() => setCurrent((value) => value - 1)}
          >
            Étape précédente
          </Button>
          <Button
            size="sm"
            disabled={current === SETUP_STEPS.length}
            onClick={() => setCurrent((value) => value + 1)}
          >
            Étape suivante
          </Button>
        </div>
      </DesignSystemSpecimen>

      <DesignSystemSpecimen label='CarouselDots : décoratifs, interactifs (onSelect), tone="inverse" sur une photo'>
        <CarouselDots count={SLIDES} index={slide} />
        <CarouselDots
          count={SLIDES}
          index={slide}
          onSelect={setSlide}
          getLabel={(index) => `Photo ${index + 1} sur ${SLIDES}`}
        />
        <div className="bg-stage flex h-16 w-40 items-end justify-center corner-m pb-m">
          <CarouselDots count={SLIDES} index={slide} tone="inverse" />
        </div>
      </DesignSystemSpecimen>
    </DesignSystemGroup>
  );
};
