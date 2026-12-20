import { DesignSystemGroup } from "./design-system-group";
import { DesignSystemSection } from "./design-system-section";
import { MOTION_TOKENS } from "./design-system.constants";
import { MotionEntrances } from "./motion-entrances";
import { MotionLanes } from "./motion-lanes";
import { TokenValues } from "./token-values";

export const MotionSection = () => (
  <DesignSystemSection
    id="mouvement"
    title="Mouvement"
    description="Les durées et courbes de Graphical, puis celles de Louez (@theme de globals.css). Chaque valeur est lue en direct : changer le mouvement dans l'éditeur change ces démonstrations."
  >
    <DesignSystemGroup
      title="Valeurs du thème"
      note="Petit pour les contrôles, menus et bulles ; grand pour les dialogues, tiroirs, toasts et panneaux (gui/foundations.md)."
    >
      <TokenValues tokens={MOTION_TOKENS} />
    </DesignSystemGroup>
    <MotionLanes />
    <MotionEntrances />
  </DesignSystemSection>
);
