"use client";

import type { ReactNode } from "react";

import { Plus } from "lucide-react";

import { Button } from "@louez/ui";
import type { EmptyIllustrationVariant } from "@louez/ui/components/empty-illustration";

import { HomeEmptyState } from "@/components/dashboard/home/home-empty-state";

import { DesignSystemGroup } from "./design-system-group";

/** The standard, in the words of `docs/design/DA.md` (« États vides »). */
const EMPTY_STATE_RULES = [
  {
    name: "Un dessin de ce qui remplira la carte",
    text: "EmptyIllustration (@louez/ui), 360 × 225 à 1:1 : des pièces de l'app en squelette sur une grille qui s'efface vers les bords. Quatre variantes : requests (rangées de demandes, photo 4:3), day (la semaine et l'agenda du jour), calendar (le mois), list (n'importe quelle liste).",
  },
  {
    name: "Une seule pièce mise en avant",
    text: "En encre à 78 %, comme la page en cours de la navigation ; les autres reculent en descendant. Seule couleur : le nombre en Outremer sur son coin (requests, list), comme les compteurs de la navigation. Ni autre teinte, ni ombre.",
  },
  {
    name: "Un titre, une phrase, au plus une action discrète",
    text: "Le titre en body-l gras, la phrase en muted, serrés sous le dessin (gap-xs : le dessin porte son propre air). L'action, seulement si elle aide, est un bouton outline : l'action principale est déjà dans l'en-tête.",
  },
  {
    name: "Plus de tuile d'icône",
    text: "Ni clé blanche, ni ombre, ni bordure autour du média. Pas de ciel non plus : plusieurs cartes peuvent être vides à la fois. Le dessin est décoratif (aria-hidden), le titre dit l'état.",
  },
] as const;

const SPECIMENS: {
  variant: EmptyIllustrationVariant;
  title: string;
  description: string;
  action?: ReactNode;
}[] = [
  {
    variant: "requests",
    title: "Vous êtes à jour",
    description: "Les nouvelles demandes de réservation arrivent ici.",
    action: (
      <Button variant="outline">
        <Plus />
        Nouvelle réservation
      </Button>
    ),
  },
  {
    variant: "day",
    title: "Rien de prévu ce jour-là",
    description: "Les départs et les retours du jour se lisent ici, heure par heure.",
    action: <Button variant="outline">Prochaine activité : jeudi 17 décembre</Button>,
  },
  {
    variant: "calendar",
    title: "Aucune réservation ce mois-ci",
    description: "Les réservations du mois se placent sur le calendrier.",
  },
  {
    variant: "list",
    title: "Vos clients apparaîtront ici",
    description: "Chaque réservation crée sa fiche client : coordonnées, historique, cautions.",
  },
  {
    variant: "customers",
    title: "Aucun client ne correspond à ces filtres.",
    description: "Essayez une autre recherche, ou élargissez les filtres.",
    action: <Button variant="outline">Réinitialiser les filtres</Button>,
  },
  {
    variant: "promoCodes",
    title: "Aucun code promo",
    description: "Créez votre premier code promo pour offrir des remises à vos clients.",
    action: (
      <Button variant="outline">
        <Plus />
        Créer un code
      </Button>
    ),
  },
  {
    variant: "referrals",
    title: "Aucun filleul",
    description: "Les loueurs qui s'inscrivent avec votre lien apparaissent ici.",
  },
  {
    variant: "conversations",
    title: "Aucune conversation pour le moment",
    description: "Les échanges avec le conseiller en ligne et l'agent vocal arrivent ici.",
  },
  {
    variant: "checks",
    title: "Rien à vérifier",
    description:
      "Les remboursements, cautions, avoirs ou messages qui ont besoin de vous apparaîtront ici.",
  },
  {
    variant: "invoices",
    title: "Aucune facture fournisseur",
    description:
      "Les factures arrivent ici dès qu'un fournisseur en adresse une à votre entreprise.",
  },
  {
    variant: "reservations",
    title: "Votre première réservation arrive",
    description:
      "En ligne ou au comptoir, chaque location arrivera ici avec son paiement et sa caution.",
  },
  {
    variant: "product",
    title: "Ajoutez un produit",
    description:
      "C'est ce que vos clients réservent. Un nom, une photo et un prix suffisent pour commencer.",
  },
  {
    variant: "units",
    title: "Aucune unité enregistrée",
    description: "Ajoutez des unités individuelles pour savoir lesquelles sont louées.",
  },
  {
    variant: "planning",
    title: "Aucune unité active à afficher",
    description: "Enregistrez ses unités : chacune aura sa ligne ici.",
  },
  {
    variant: "activity",
    title: "Aucune activité enregistrée",
    description: "Chaque sortie, retour et réparation d'une unité s'inscrira ici.",
  },
  {
    variant: "accessories",
    title: "Aucun accessoire lié",
    description: "Proposez des produits à louer avec celui-ci.",
  },
  {
    variant: "payment",
    title: "Activez le paiement en ligne",
    description: "Vos clients paient en réservant. Paiement sécurisé par Stripe.",
  },
  {
    variant: "share",
    title: "Partagez votre boutique",
    description:
      "Envoyez votre lien à vos clients, ou ajoutez-le à votre fiche Google et à vos réseaux.",
  },
  {
    variant: "loadError",
    title: "Une erreur est survenue",
    description: "Impossible de charger cette page. Réessayez.",
  },
  {
    variant: "partners",
    title: "Récompensez ceux qui vous recommandent",
    description:
      "Le camping, l'hôtel ou l'office de tourisme du coin envoie déjà des clients ? Donnez-lui un lien : Louez compte les réservations et calcule sa commission.",
  },
];

export const EmptyStatesPatterns = () => (
  <DesignSystemGroup
    id="motifs-vides"
    title="États vides"
    note="Le standard, tiré de l'accueil : le dessin au trait de ce qui remplira la carte, un titre, une phrase et, au besoin, une action discrète. Les écrans à clé blanche ou à illustration de verre passeront à ce modèle."
  >
    <ul className="bg-card shadow-card divide-y divide-border corner-l">
      {EMPTY_STATE_RULES.map((rule) => (
        <li key={rule.name} className="space-y-xxs px-xl py-m">
          <p className="text-body-m font-medium">{rule.name}</p>
          <p className="text-muted-foreground text-body-s text-pretty">{rule.text}</p>
        </li>
      ))}
    </ul>

    <div className="grid gap-l lg:grid-cols-2">
      {SPECIMENS.map((specimen) => (
        <div key={specimen.variant} className="flex flex-col gap-s">
          <p className="text-muted-foreground font-data text-body-xs">
            EmptyIllustration variant=&quot;{specimen.variant}&quot;
            {specimen.action ? " + action outline" : ""}
          </p>
          <div className="bg-card shadow-card flex flex-1 corner-l">
            <HomeEmptyState
              illustration={specimen.variant}
              title={specimen.title}
              description={specimen.description}
              action={specimen.action}
            />
          </div>
        </div>
      ))}
    </div>
  </DesignSystemGroup>
);
