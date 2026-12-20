import { AiAgentsPattern } from "./ai-agents-pattern";
import { DashboardTilesPattern } from "./dashboard-tiles-pattern";
import { DesignSystemSection } from "./design-system-section";
import { EmptyStatesPatterns } from "./empty-states-patterns";
import { OfferTilesPattern } from "./offer-tiles-pattern";
import { RowsPattern } from "./rows-pattern";
import { SkyDialogsPattern } from "./sky-dialogs-pattern";
import { StatusPatterns } from "./status-patterns";
import { UnrenderedPatterns } from "./unrendered-patterns";

/** The back office's own patterns, rendered with the real components and fixture props. */
export const PatternsSection = () => (
  <DesignSystemSection
    id="motifs"
    title="Motifs Louez"
    description="Les motifs du back-office construits sur la bibliothèque : les vrais composants de apps/web/components, nourris de données d'exemple."
  >
    <StatusPatterns />
    <EmptyStatesPatterns />
    <SkyDialogsPattern />
    <OfferTilesPattern />
    <AiAgentsPattern />
    <DashboardTilesPattern />
    <RowsPattern />
    <UnrenderedPatterns />
  </DesignSystemSection>
);
