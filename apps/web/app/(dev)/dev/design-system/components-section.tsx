import { ActionBarDemo } from "./action-bar-demo";
import { AlertsDemo } from "./alerts-demo";
import { BadgesDemo } from "./badges-demo";
import { ButtonGroupDemo } from "./button-group-demo";
import { ButtonsDemo } from "./buttons-demo";
import { CardsDemo } from "./cards-demo";
import { ChipDemo } from "./chip-demo";
import { ChoiceControlsDemo } from "./choice-controls-demo";
import { ClipboardDemo } from "./clipboard-demo";
import { DataDisplayDemo } from "./data-display-demo";
import { DescriptionListDemo } from "./description-list-demo";
import { DesignSystemSection } from "./design-system-section";
import { DialogsDemo } from "./dialogs-demo";
import { EmptyStateDemo } from "./empty-state-demo";
import { FieldDemo } from "./field-demo";
import { FloatingDemo } from "./floating-demo";
import { IconTileDemo } from "./icon-tile-demo";
import { ListDemo } from "./list-demo";
import { MediaDemo } from "./media-demo";
import { NavigationDemo } from "./navigation-demo";
import { NumberFieldsDemo } from "./number-fields-demo";
import { PageHeaderDemo } from "./page-header-demo";
import { PickersDemo } from "./pickers-demo";
import { ProgressDemo } from "./progress-demo";
import { RadioCardDemo } from "./radio-card-demo";
import { SegmentedControlDemo } from "./segmented-control-demo";
import { StatDemo } from "./stat-demo";
import { StepsDemo } from "./steps-demo";
import { TextFieldsDemo } from "./text-fields-demo";
import { ToastsDemo } from "./toasts-demo";

const CLUSTER_CLASS = "scroll-mt-20 space-y-[calc(var(--space-xxl)*4/3)]";

/** Every component of packages/ui/src/components, grouped as the nav lists them. */
export const ComponentsSection = () => (
  <DesignSystemSection
    id="composants"
    title="Composants"
    description="La bibliothèque partagée (@louez/ui) telle que le back-office la porte : variantes, tailles et états, fenêtres et menus ouvrables."
  >
    <div id="composants-actions" className={CLUSTER_CLASS}>
      <ButtonsDemo />
      <ButtonGroupDemo />
      <BadgesDemo />
      <ChipDemo />
      <IconTileDemo />
    </div>
    <div id="composants-messages" className={CLUSTER_CLASS}>
      <AlertsDemo />
      <CardsDemo />
      <EmptyStateDemo />
      <StatDemo />
    </div>
    <div id="composants-saisie" className={CLUSTER_CLASS}>
      <TextFieldsDemo />
      <FieldDemo />
      <NumberFieldsDemo />
    </div>
    <div id="composants-choix" className={CLUSTER_CLASS}>
      <ChoiceControlsDemo />
      <RadioCardDemo />
      <SegmentedControlDemo />
    </div>
    <div id="composants-listes" className={CLUSTER_CLASS}>
      <PickersDemo />
    </div>
    <div id="composants-structure" className={CLUSTER_CLASS}>
      <PageHeaderDemo />
      <ListDemo />
      <DescriptionListDemo />
    </div>
    <div id="composants-progression" className={CLUSTER_CLASS}>
      <ProgressDemo />
      <StepsDemo />
      <ActionBarDemo />
    </div>
    <div id="composants-fenetres" className={CLUSTER_CLASS}>
      <DialogsDemo />
    </div>
    <div id="composants-flottants" className={CLUSTER_CLASS}>
      <FloatingDemo />
    </div>
    <div id="composants-toasts" className={CLUSTER_CLASS}>
      <ToastsDemo />
    </div>
    <div id="composants-navigation" className={CLUSTER_CLASS}>
      <NavigationDemo />
    </div>
    <div id="composants-donnees" className={CLUSTER_CLASS}>
      <DataDisplayDemo />
      <MediaDemo />
      <ClipboardDemo />
    </div>
  </DesignSystemSection>
);
