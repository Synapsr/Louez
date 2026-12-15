"use client";

import type { ReactNode } from "react";

import { Button, toastManager } from "@louez/ui";

import { HomeOfferDismiss } from "@/components/dashboard/home/home-offer-dismiss";
import { HomeOfferStillSky, HomeOfferTile } from "@/components/dashboard/home/home-offer-tile";
import {
  AssistantVignette,
  FirstProductVignette,
  PlanOfferVignette,
  ReeentPaymentsVignette,
  ReeentSeatsVignette,
  ReeentWaitingVignette,
  TestReservationVignette,
  VisibilityVignette,
} from "@/components/dashboard/home/home-offer-vignettes";
import { HomeOffersRow } from "@/components/dashboard/home/home-offers-row";
import { WhatsNewHomeTile } from "@/components/dashboard/home/whats-new-home-tile";
import { reeentRichTags } from "@/components/shared/reeent-rich-tags";

import { DesignSystemGroup } from "./design-system-group";

const announceDismiss = () => toastManager.add({ title: "Offre masquée (démo)" });
const announceAction = () => toastManager.add({ title: "Action de la carte (démo)" });
const dismiss = <HomeOfferDismiss label="Masquer" onDismiss={announceDismiss} />;

/** The card's buttons: the primary one in ink, an optional quiet secondary. */
const actions = (primary: string, secondary?: string) => (
  <>
    <Button size="sm" onClick={announceAction}>
      {primary}
    </Button>
    {secondary && (
      <Button size="sm" variant="ghost" onClick={announceAction}>
        {secondary}
      </Button>
    )}
  </>
);

const reeent = reeentRichTags.reeent();

/** Shown beside the assistant card: it leaves its own "Le faire avec l'IA" out (home-next-step-card.tsx). */
const FirstProduct = () => (
  <HomeOfferTile
    tone="louez"
    vignette={<FirstProductVignette />}
    title="Mettez votre premier produit en location"
    text="Une photo et un prix suffisent pour commencer à louer."
    actions={actions("Ajouter un produit")}
  />
);

const Assistant = () => (
  <HomeOfferTile
    tone="agent"
    vignette={<AssistantVignette />}
    title="Configurez votre boutique avec l'IA"
    text="Claude, ChatGPT ou Mistral Vibe ajoute vos produits et règle vos tarifs pour vous."
    actions={actions("Connecter")}
    dismiss={dismiss}
  />
);

const PlanOffer = () => (
  <HomeOfferTile
    tone="louez"
    vignette={
      <PlanOfferVignette planName="Pro" paid="73 €" planPrice="47 €" planShare={46.8 / 72.8} />
    }
    title="Avec Pro, vous auriez économisé 26 €"
    text="Calculé sur le mois dernier. Sans engagement."
    actions={actions("Passer à Pro", "Comment c'est calculé")}
    dismiss={dismiss}
  />
);

const LaunchSeats = () => (
  <HomeOfferTile
    tone="reeent"
    vignette={<ReeentSeatsVignette remaining={985} />}
    title={<>Soyez visible sur {reeent}, la marketplace de la location</>}
    text="Offre de lancement : 0 € de commission à vie, encore 985 places."
    actions={actions("Découvrir reeent")}
    dismiss={dismiss}
  />
);

/** Featured on the home (FEATURED_HOME_NEXT_STEPS): the whole row to itself. */
const TestReservation = () => (
  <HomeOfferTile
    tone="louez"
    featured
    vignette={<TestReservationVignette />}
    title="Testez votre boutique comme un client"
    text="Rien n'est payé : vous réservez, puis vous gérez la réservation ici."
    actions={actions("Tester ma boutique", "Plus tard")}
  />
);

const Visibility = () => (
  <HomeOfferTile
    tone="louez"
    vignette={<VisibilityVignette />}
    title="Trouvez vos premiers clients"
    text="Vos premiers clients sont les gens qui vous connaissent déjà."
    actions={actions("Prévenir mes proches")}
    dismiss={dismiss}
  />
);

/**
 * As the home lays them, at the home's own width (1080px, a 1440px screen): its
 * container, its row of halves. This page's column is narrower, so the row is
 * drawn at 70 % rather than stacked: the halves only start at 55rem.
 */
const HomeRow = ({ children, filler }: { children: ReactNode; filler?: ReactNode }) => (
  <div className="@container/home w-270 [zoom:0.7]">
    <HomeOffersRow filler={filler}>{children}</HomeOffersRow>
  </div>
);

export const OfferTilesPattern = () => (
  <DesignSystemGroup
    id="motifs-offres"
    title="Cartes d'offre de l'accueil"
    note="HomeOfferTile : une carte blanche basse, la moitié de la rangée dès 55rem (sur les colonnes des cartes du dessous), pleine largeur en dessous ; deux au plus côte à côte, de même hauteur. À gauche, une fenêtre de Ciel (Lagon, Prune, Ambre ; 4 px du bord, coin concentrique de 12 px, 184 px de large, la hauteur des mots) porte une vignette de pièces d'interface miniatures qui débordent exprès de la fenêtre ; à droite, le titre (body-xl, 500), une ligne grise (body-m) et de vrais boutons sm : en rectangle arrondi (corner-s, jamais de pilule dans la carte), le principal à l'encre, au plus un secondaire ghost. Côte à côte, une carte laisse ce que sa voisine offre (premier produit sans son option IA à côté de l'assistant). La carte elle-même ne réagit pas au pointeur. Un seul ciel bouge : celui de la première carte. Ici à 70 %, à la largeur de l'accueil. Seule, une carte a la dernière Nouveauté à côté d'elle (ciel fixe, bouton Voir) ; sans nouveauté, un emplacement vide. Une carte mise en avant (la réservation test, liste FEATURED_HOME_NEXT_STEPS) prend toute la rangée, rien à côté : fenêtre de 336 × 160 px (mêmes 4 px, même coin de 12 px) et vignette plus large (quatre réservations), mots limités à 65 caractères de la ligne grise, boutons au bout de la ligne, centrés sur la hauteur, dès 52rem de carte ; une deuxième carte attend son tour. L'attente reeent est sur Ambre aussi : la clé blanche de reeent (son r en Lueur) × la clé blanche de Stripe (le S en blurple #635BFF), 48 px chacune, et sous celle de Stripe une puce « Vérification en cours » au point qui pulse (fixe si le mouvement est réduit). La croix est carrée dans le coin (8 px, concentrique). Sur téléphone, la fenêtre devient une bande au-dessus des mots."
  >
    <div className="grid gap-xxl">
      <p className="text-muted-foreground text-body-s">
        Carte mise en avant : la réservation test, seule sur la rangée
      </p>
      <HomeRow>
        <TestReservation />
      </HomeRow>

      <p className="text-muted-foreground text-body-s">Une carte seule et la dernière Nouveauté</p>
      <HomeOfferStillSky>
        <HomeRow>
          <PlanOffer />
        </HomeRow>
      </HomeOfferStillSky>

      <p className="text-muted-foreground text-body-s">Deux cartes côte à côte</p>
      <HomeOfferStillSky>
        <HomeRow>
          <FirstProduct />
          <Assistant />
        </HomeRow>
        <HomeRow>
          <PlanOffer />
          <LaunchSeats />
        </HomeRow>
      </HomeOfferStillSky>

      <p className="text-muted-foreground text-body-s">
        Une carte seule, sans Nouveauté : l&apos;emplacement vide
      </p>
      <HomeOfferStillSky>
        <HomeRow filler={<WhatsNewHomeTile latest={null} />}>
          <Visibility />
        </HomeRow>
      </HomeOfferStillSky>

      <p className="text-muted-foreground text-body-s">reeent et Stripe</p>
      <HomeOfferStillSky>
        <HomeRow>
          <HomeOfferTile
            tone="reeent"
            vignette={<ReeentPaymentsVignette />}
            title={<>Activez le paiement en ligne pour apparaître sur {reeent}</>}
            text="reeent publie votre boutique dès que Stripe peut encaisser vos clients."
            actions={actions("Activer")}
          />
          <HomeOfferTile
            tone="reeent"
            vignette={<ReeentWaitingVignette />}
            title="Stripe vérifie votre identité"
            text="Votre boutique apparaîtra ensuite automatiquement sur reeent."
          />
        </HomeRow>
      </HomeOfferStillSky>
    </div>
  </DesignSystemGroup>
);
