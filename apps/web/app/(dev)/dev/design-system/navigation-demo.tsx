"use client";

import { useState } from "react";

import { ChevronDown } from "lucide-react";

import {
  Button,
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
  StepActions,
  StepContent,
  Stepper,
  Tabs,
  TabsList,
  TabsPanel,
  TabsTab,
} from "@louez/ui";
import { DesignSystemGroup } from "./design-system-group";
import { DesignSystemSpecimen } from "./design-system-specimen";
import { SidebarDemo } from "./sidebar-demo";
import { SidebarShellDemo } from "./sidebar-shell-demo";

const TABS_VARIANTS = ["default", "underline"] as const;

const STEPS = [
  { id: "client", title: "Client", description: "Qui loue" },
  { id: "articles", title: "Articles", description: "Quoi et combien" },
  { id: "dates", title: "Dates", description: "Retrait et retour" },
  { id: "paiement", title: "Paiement", description: "Acompte et caution" },
];

export const NavigationDemo = () => {
  const [step, setStep] = useState(1);

  return (
    <DesignSystemGroup
      title="Tabs, Stepper, Collapsible, Sidebar"
      note="Les éléments de navigation, interactifs."
    >
      {TABS_VARIANTS.map((variant) => (
        <DesignSystemSpecimen key={variant} label={`Tabs variant="${variant}"`} className="block">
          <Tabs defaultValue="upcoming">
            {/* Four tabs outgrow a phone: the strip scrolls. */}
            <div className="max-w-full overflow-x-auto">
              <TabsList variant={variant}>
                <TabsTab value="upcoming">À venir</TabsTab>
                <TabsTab value="ongoing">En cours</TabsTab>
                <TabsTab value="past">Passées</TabsTab>
                <TabsTab value="archived" disabled>
                  Archivées
                </TabsTab>
              </TabsList>
            </div>
            <TabsPanel value="upcoming" className="text-muted-foreground pt-l text-body-m">
              4 retraits prévus cette semaine.
            </TabsPanel>
            <TabsPanel value="ongoing" className="text-muted-foreground pt-l text-body-m">
              2 locations en cours.
            </TabsPanel>
            <TabsPanel value="past" className="text-muted-foreground pt-l text-body-m">
              128 locations terminées.
            </TabsPanel>
          </Tabs>
        </DesignSystemSpecimen>
      ))}

      {/* The page frame's inline padding: StepActions bleeds by exactly that much. */}
      <DesignSystemSpecimen
        label="Stepper, StepContent, StepActions"
        className="block space-y-l px-xl sm:px-xxl lg:px-[calc(var(--space-xxl)*4/3)]"
      >
        <Stepper steps={STEPS} currentStep={step} onStepClick={setStep} />
        <StepContent key={step}>
          <p className="text-body-m">
            Étape {step + 1} : {STEPS[step].title.toLowerCase()}.
          </p>
        </StepContent>
        <StepActions position="sticky">
          <Button
            variant="ghost"
            disabled={step === 0}
            onClick={() => setStep((current) => current - 1)}
          >
            Retour
          </Button>
          <Button
            disabled={step === STEPS.length - 1}
            onClick={() => setStep((current) => current + 1)}
          >
            Continuer
          </Button>
        </StepActions>
      </DesignSystemSpecimen>

      <DesignSystemSpecimen label="Collapsible" className="block">
        <Collapsible>
          <CollapsibleTrigger render={<Button variant="ghost" />}>
            Options avancées
            <ChevronDown data-slot="icon" />
          </CollapsibleTrigger>
          <CollapsiblePanel>
            <p className="text-muted-foreground pt-m text-body-m">
              Délai entre deux locations, quantité minimale, réservation le jour même.
            </p>
          </CollapsiblePanel>
        </Collapsible>
      </DesignSystemSpecimen>

      <SidebarDemo />
      <SidebarShellDemo />
    </DesignSystemGroup>
  );
};
