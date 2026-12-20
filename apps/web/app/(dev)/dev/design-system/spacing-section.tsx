import { DesignSystemGroup } from "./design-system-group";
import { DesignSystemSection } from "./design-system-section";
import { SPACE_MULTIPLES, SPACE_STEPS } from "./design-system.constants";
import { SpacingBars } from "./spacing-bars";

export const SpacingSection = () => (
  <DesignSystemSection
    id="espacements"
    title="Espacements"
    description="Les pas space-* (p-, m-, gap-, space-), mesurés sur une barre de leur largeur."
  >
    <DesignSystemGroup title="Échelle">
      <SpacingBars steps={SPACE_STEPS} />
    </DesignSystemGroup>
    <DesignSystemGroup
      title="Multiples de XXL"
      note="Au-delà du pas XXL, le code écrit un multiple : à nommer ou à faire entrer dans l'échelle. Les usages sont ceux relevés à l'installation (graphical/install/install-report.md), pas un compte en direct."
    >
      <SpacingBars steps={SPACE_MULTIPLES} />
    </DesignSystemGroup>
  </DesignSystemSection>
);
