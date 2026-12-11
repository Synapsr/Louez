import { DesignSystemGroup } from "./design-system-group";

const UNRENDERED_PATTERNS = [
  {
    name: "Carte d'état (StatusCover)",
    path: "app/(dashboard)/dashboard/reservations/[id]/smart-reservation-actions.tsx",
    reason:
      "Fonction privée de SmartReservationActions, qui lit le contexte de la boutique et lance les mutations de la réservation. Ses Ciels sont dans « Couvertures d'état », ceux des propositions dans « Palettes de statuts ».",
  },
  {
    name: "Compteurs de notification de la navigation",
    path: "components/dashboard/dashboard-navigation.tsx, dashboard-notifications-button.tsx",
    reason:
      "Classes privées (MARKER, PENDING_COUNT) dans des composants qui lisent la session, la boutique et le polling des réservations. Ils lisent --info (Outremer), dans « Signaux ».",
  },
  {
    name: "Alerte des demandes en attente",
    path: "components/dashboard/pending-reservations-alert.tsx",
    reason: "Lit le compteur de ReservationPollingProvider (requêtes de la boutique).",
  },
  {
    name: "Pastille « Nouveau »",
    path: "components/dashboard/new-feature-badge.tsx",
    reason: "Lit WhatsNewProvider (l'état vu ou non de chaque annonce, côté serveur).",
  },
  {
    name: "Bannières reeent et offre d'abonnement",
    path: "components/dashboard/home/reeent-offer-banner.tsx, plan-offer-card.tsx",
    reason:
      "Construites sur l'offre renvoyée par l'API ; la tuile qu'elles habillent (HomeOfferTile) est rendue ci-dessus.",
  },
] as const;

export const UnrenderedPatterns = () => (
  <DesignSystemGroup
    id="motifs-absents"
    title="Non rendus ici"
    note="Ces motifs ont besoin de données serveur ou d'un contexte de boutique : ils restent à voir dans le back-office."
  >
    <ul className="bg-card shadow-card divide-y divide-border corner-l">
      {UNRENDERED_PATTERNS.map((pattern) => (
        <li key={pattern.name} className="space-y-xxs px-xl py-l">
          <p className="text-body-m font-medium">{pattern.name}</p>
          <p className="text-muted-foreground font-data text-body-xs">{pattern.path}</p>
          <p className="text-muted-foreground text-body-s text-pretty">{pattern.reason}</p>
        </li>
      ))}
    </ul>
  </DesignSystemGroup>
);
