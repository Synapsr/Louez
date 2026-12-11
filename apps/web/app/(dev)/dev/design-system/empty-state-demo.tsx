import { Plus } from "lucide-react";

import { Button } from "@louez/ui";
import { EmptyIllustration } from "@louez/ui/components/empty-illustration";
import {
  EmptyState,
  EmptyStateActions,
  EmptyStateContent,
  EmptyStateDescription,
  EmptyStateMedia,
  EmptyStateTitle,
} from "@louez/ui/components/empty-state";

import { DesignSystemGroup } from "./design-system-group";

export const EmptyStateDemo = () => (
  <DesignSystemGroup
    id="composants-empty-state"
    title="EmptyState"
    note="Le squelette partagé des états vides : média, titre, description, actions. Le média est un EmptyIllustration, sans tuile ; le titre et la phrase se serrent dessous, l'action est un bouton outline. size=section dans une carte, size=page pour une page entière. Le standard complet est dans « États vides »."
  >
    <div className="grid gap-l lg:grid-cols-2">
      <div className="bg-card shadow-card flex corner-l">
        <EmptyState size="section" className="max-w-full flex-1 gap-xs">
          <EmptyStateMedia className="max-w-full">
            <EmptyIllustration variant="calendar" />
          </EmptyStateMedia>
          <EmptyStateContent className="flex max-w-sm flex-col items-center gap-s space-y-zero">
            <EmptyStateTitle className="text-body-l font-heavy text-balance">
              Aucun retour aujourd'hui
            </EmptyStateTitle>
            <EmptyStateDescription>
              Les retours prévus s'affichent ici, avec le matériel à contrôler.
            </EmptyStateDescription>
          </EmptyStateContent>
        </EmptyState>
      </div>
      <div className="bg-card shadow-card flex corner-l">
        <EmptyState size="section" className="max-w-full flex-1 gap-xs">
          <EmptyStateMedia className="max-w-full">
            <EmptyIllustration variant="list" />
          </EmptyStateMedia>
          <EmptyStateContent className="flex max-w-sm flex-col items-center gap-s space-y-zero">
            <EmptyStateTitle render={<h4 />} className="text-body-l font-heavy text-balance">
              Votre catalogue est vide
            </EmptyStateTitle>
            <EmptyStateDescription>
              Une photo, un prix par jour : votre boutique peut ouvrir.
            </EmptyStateDescription>
          </EmptyStateContent>
          <EmptyStateActions className="mt-m">
            <Button variant="outline">
              <Plus />
              Ajouter un produit
            </Button>
          </EmptyStateActions>
        </EmptyState>
      </div>
    </div>
  </DesignSystemGroup>
);
