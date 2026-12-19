"use client";

import { useState } from "react";

import { ArrowLeft, Bike, MoreHorizontal, Plus } from "lucide-react";

import { Badge, Button } from "@louez/ui";
import { IconTile } from "@louez/ui/components/icon-tile";
import {
  DetailHeader,
  DetailHeaderActions,
  DetailHeaderContent,
  DetailHeaderLeading,
  DetailHeaderMeta,
  DetailHeaderTitle,
  PageHeader,
  PageHeaderActions,
  PageHeaderBack,
  PageHeaderContent,
  PageHeaderDescription,
  PageHeaderSkeleton,
  PageHeaderTitle,
} from "@louez/ui/components/page-header";

import { DesignSystemGroup } from "./design-system-group";
import { DesignSystemSpecimen } from "./design-system-specimen";

// The board's own outline keeps h2 and h3: the specimens' titles render as h4.
const SPECIMEN_HEADING = <h4 />;

export const PageHeaderDemo = () => {
  const [compact, setCompact] = useState(false);

  return (
    <DesignSystemGroup
      id="composants-page-header"
      title="PageHeader, PageHeaderSkeleton, DetailHeader"
      note="L'en-tête d'une page (titre, description, actions, retour) et celui d'une fiche (vignette, titre, méta, actions ; collant et compact une fois la page défilée). Les actions se centrent sur le bloc titre + description. Le squelette est posé sur les mêmes pièces : régler l'espacement de l'un règle l'autre. Ici les titres sont rendus en h4 pour garder le plan de la page."
    >
      {(["page", "section"] as const).map((size) => (
        <DesignSystemSpecimen
          key={size}
          label={`PageHeader, PageHeaderTitle size="${size}"`}
          className="block"
        >
          <PageHeader>
            <PageHeaderContent>
              <PageHeaderTitle size={size} render={SPECIMEN_HEADING}>
                Réservations
              </PageHeaderTitle>
              <PageHeaderDescription>
                Les demandes, les retraits et les retours de votre boutique.
              </PageHeaderDescription>
            </PageHeaderContent>
            <PageHeaderActions>
              <Button variant="outline">Exporter</Button>
              <Button>
                <Plus data-slot="icon" />
                Nouvelle réservation
              </Button>
            </PageHeaderActions>
          </PageHeader>
        </DesignSystemSpecimen>
      ))}

      <DesignSystemSpecimen
        label="PageHeaderBack (un lien de retour au-dessus du titre)"
        className="block"
      >
        <PageHeader>
          <PageHeaderContent>
            <PageHeaderBack href="#composants-page-header">
              <ArrowLeft className="size-4" />
              Produits
            </PageHeaderBack>
            <PageHeaderTitle render={SPECIMEN_HEADING}>Nouveau produit</PageHeaderTitle>
          </PageHeaderContent>
        </PageHeader>
      </DesignSystemSpecimen>

      <DesignSystemSpecimen
        label="PageHeaderSkeleton : page avec 2 actions ; section sans description"
        className="block space-y-xl"
      >
        <PageHeaderSkeleton actions={2} />
        <PageHeaderSkeleton size="section" description={false} />
      </DesignSystemSpecimen>

      <DesignSystemSpecimen
        label={`DetailHeader : compact=${compact} (le bouton bascule le titre réduit)`}
        className="block"
      >
        <DetailHeader compact={compact}>
          <DetailHeaderLeading>
            <IconTile size={compact ? "sm" : "lg"}>
              <Bike />
            </IconTile>
          </DetailHeaderLeading>
          <DetailHeaderContent>
            <DetailHeaderTitle render={SPECIMEN_HEADING}>
              Vélo électrique Moustache
            </DetailHeaderTitle>
            <DetailHeaderMeta>
              <Badge variant="success">Publié</Badge>
              <span>6 unités · 45,00 € / jour</span>
            </DetailHeaderMeta>
          </DetailHeaderContent>
          <DetailHeaderActions>
            <Button variant="outline" onClick={() => setCompact((current) => !current)}>
              {compact ? "Taille normale" : "Compacter"}
            </Button>
            <Button size="icon" variant="ghost" aria-label="Plus d'actions">
              <MoreHorizontal />
            </Button>
          </DetailHeaderActions>
        </DetailHeader>
      </DesignSystemSpecimen>

      <DesignSystemSpecimen
        label="DetailHeader sticky : collant en haut de sa zone de défilement"
        className="block p-zero"
      >
        <div className="h-48 overflow-y-auto corner-l">
          <DetailHeader sticky compact className="px-xl">
            <DetailHeaderContent>
              <DetailHeaderTitle render={SPECIMEN_HEADING}>
                R-2412 · Maëlle Le Gall
              </DetailHeaderTitle>
            </DetailHeaderContent>
            <DetailHeaderActions>
              <Button size="sm">Confirmer</Button>
            </DetailHeaderActions>
          </DetailHeader>
          <div className="text-muted-foreground space-y-m px-xl py-l text-body-m">
            {Array.from({ length: 8 }, (_, index) => (
              <p key={index}>Ligne {index + 1} de la fiche : faites défiler.</p>
            ))}
          </div>
        </div>
      </DesignSystemSpecimen>
    </DesignSystemGroup>
  );
};
