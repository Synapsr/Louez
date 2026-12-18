import type { ComponentType } from "react";

import { SettingsLayoutFrame } from "@/components/dashboard/settings-layout-frame";
import { SettingsNav } from "@/components/dashboard/settings-nav";

import AccountLoading from "../account/loading";
import AdvisorLoading from "../ai-assistant/advisor/loading";
import AiAssistantLoading from "../ai-assistant/loading";
import ConversationsLoading from "../ai-assistant/conversations/loading";
import VoiceLoading from "../ai-assistant/voice/loading";
import AiCreditsLoading from "../ai-credits/loading";
import AiAnalyticsLoading from "../analytics/ai/loading";
import { AnalyticsLayoutContent } from "../analytics/analytics-layout-content";
import { ExploreWithAi } from "../analytics/explore-with-ai";
import AnalyticsLoading from "../analytics/loading";
import TrafficAnalyticsLoading from "../analytics/traffic/loading";
import { UnifiedPeriodFilter } from "../analytics/unified-period-filter";
import CustomerDetailLoading from "../customers/[id]/loading";
import CustomersLoading from "../customers/loading";
import NewCustomerLoading from "../customers/new/loading";
import InboxLoading from "../inbox/loading";
import { DashboardLoadingFor } from "../dashboard-loading";
import ProductDetailLoading from "../products/[id]/loading";
import ProductsLoading from "../products/loading";
import NewProductLoading from "../products/new/loading";
import PurchaseInvoicesLoading from "../purchase-invoices/loading";
import ReferralsLoading from "../referrals/loading";
import EditReservationLoading from "../reservations/[id]/edit/loading";
import InspectionComparisonLoading from "../reservations/[id]/inspection/compare/loading";
import InspectionLoading from "../reservations/[id]/inspection/[type]/loading";
import ReservationDetailLoading from "../reservations/[id]/loading";
import ReservationArchiveLoading from "../reservations/archive/loading";
import ReservationsLoading from "../reservations/loading";
import NewReservationLoading from "../reservations/new/loading";
import SettingsLoading from "../settings/loading";
import SmsLoading from "../sms/loading";
import SubscriptionLoading from "../subscription/loading";
import TeamLoading from "../team/loading";
import VisibilityLoading from "../visibility/loading";
import WhatsNewLoading from "../whats-new/loading";

/** A settings page's loading screen in their frame, beside the real menu, as it shows there. */
const SettingsInFrame = () => (
  <SettingsLayoutFrame title="Paramètres" nav={<SettingsNav />}>
    <SettingsLoading />
  </SettingsLayoutFrame>
);

/** An analytics page's loading screen under the section's real header, as it shows there. */
const inAnalyticsHeader = (Loading: ComponentType) => {
  const InAnalyticsHeader = () => (
    <AnalyticsLayoutContent
      periodFilter={
        <div className="flex flex-wrap items-center gap-m">
          <ExploreWithAi />
          <UnifiedPeriodFilter className="shrink-0 max-md:flex-1" />
        </div>
      }
    >
      <Loading />
    </AnalyticsLayoutContent>
  );
  return InAnalyticsHeader;
};

/** The dashboard's own loading screen, as it shows on the way home and into the settings. */
const HomeEntry = () => <DashboardLoadingFor pathname="/dashboard" />;
const SettingsEntry = () => <DashboardLoadingFor pathname="/dashboard/settings/delivery" />;

/**
 * Every loading screen of the dashboard, by the route it stands in for: the
 * dev gallery draws one in the dashboard's frame, beside a link to the real
 * screen, so the two can be laid over each other. `real` is a path of the
 * demo store, or a list path when the screen needs a record id.
 */
export const SKELETON_SCREENS: Record<
  string,
  { label: string; real: string; Loading: ComponentType }
> = {
  home: { label: "Accueil", real: "/dashboard", Loading: HomeEntry },
  reservations: {
    label: "Réservations",
    real: "/dashboard/reservations",
    Loading: ReservationsLoading,
  },
  "reservation-new": {
    label: "Nouvelle réservation",
    real: "/dashboard/reservations/new",
    Loading: NewReservationLoading,
  },
  "reservation-detail": {
    label: "Fiche de réservation",
    real: "/dashboard/reservations",
    Loading: ReservationDetailLoading,
  },
  "reservation-edit": {
    label: "Modifier une réservation",
    real: "/dashboard/reservations",
    Loading: EditReservationLoading,
  },
  "reservation-archive": {
    label: "Archive des réservations",
    real: "/dashboard/reservations/archive",
    Loading: ReservationArchiveLoading,
  },
  "inspection-compare": {
    label: "Comparer les états des lieux",
    real: "/dashboard/reservations",
    Loading: InspectionComparisonLoading,
  },
  inspection: {
    label: "État des lieux",
    real: "/dashboard/reservations",
    Loading: InspectionLoading,
  },
  products: { label: "Produits", real: "/dashboard/products", Loading: ProductsLoading },
  "product-detail": {
    label: "Fiche produit",
    real: "/dashboard/products",
    Loading: ProductDetailLoading,
  },
  "product-new": {
    label: "Nouveau produit",
    real: "/dashboard/products/new",
    Loading: NewProductLoading,
  },
  customers: { label: "Clients", real: "/dashboard/customers", Loading: CustomersLoading },
  "customer-detail": {
    label: "Fiche client",
    real: "/dashboard/customers",
    Loading: CustomerDetailLoading,
  },
  "customer-new": {
    label: "Nouveau client",
    real: "/dashboard/customers/new",
    Loading: NewCustomerLoading,
  },
  settings: {
    label: "Réglages (d’une page à l’autre)",
    real: "/dashboard/settings/delivery",
    Loading: SettingsInFrame,
  },
  "settings-entry": {
    label: "Réglages (en y entrant)",
    real: "/dashboard/settings/delivery",
    Loading: SettingsEntry,
  },
  team: { label: "Équipe", real: "/dashboard/team", Loading: TeamLoading },
  analytics: {
    label: "Analyse des ventes",
    real: "/dashboard/analytics/sales",
    Loading: inAnalyticsHeader(AnalyticsLoading),
  },
  "analytics-traffic": {
    label: "Analyse du trafic",
    real: "/dashboard/analytics/traffic",
    Loading: inAnalyticsHeader(TrafficAnalyticsLoading),
  },
  "analytics-ai": {
    label: "Visites des IA",
    real: "/dashboard/analytics/ai",
    Loading: inAnalyticsHeader(AiAnalyticsLoading),
  },
  "whats-new": { label: "Nouveautés", real: "/dashboard/whats-new", Loading: WhatsNewLoading },
  visibility: {
    label: "Se faire connaître",
    real: "/dashboard/visibility",
    Loading: VisibilityLoading,
  },
  "ai-assistant": {
    label: "Assistant IA",
    real: "/dashboard/ai-assistant",
    Loading: AiAssistantLoading,
  },
  advisor: {
    label: "Conseiller en ligne",
    real: "/dashboard/ai-assistant/advisor",
    Loading: AdvisorLoading,
  },
  conversations: {
    label: "Conversations",
    real: "/dashboard/ai-assistant/conversations",
    Loading: ConversationsLoading,
  },
  voice: { label: "Agent vocal", real: "/dashboard/ai-assistant/voice", Loading: VoiceLoading },
  "ai-credits": { label: "Crédits IA", real: "/dashboard/ai-credits", Loading: AiCreditsLoading },
  account: { label: "Compte", real: "/dashboard/account", Loading: AccountLoading },
  subscription: {
    label: "Abonnement",
    real: "/dashboard/subscription",
    Loading: SubscriptionLoading,
  },
  sms: { label: "SMS", real: "/dashboard/sms", Loading: SmsLoading },
  referrals: { label: "Parrainage", real: "/dashboard/referrals", Loading: ReferralsLoading },
  inbox: { label: "À regarder", real: "/dashboard/inbox", Loading: InboxLoading },
  "purchase-invoices": {
    label: "Factures d’achat",
    real: "/dashboard/purchase-invoices",
    Loading: PurchaseInvoicesLoading,
  },
};
