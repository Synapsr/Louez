import { DesignSystemGroup } from "./design-system-group";
import { DesignSystemSection } from "./design-system-section";
import {
  GENERATED_COLOR_GROUPS,
  GRAPHICAL_COLOR_LEVELS,
  GRAPHICAL_COLORS,
  GRAPHICAL_SETTING_TOKENS,
  OTHER_COLOR_GROUPS,
  RESERVATION_GROUPS,
  ROLE_GROUPS,
  SIGNAL_GROUP,
  type TokenGroup,
} from "./design-system.constants";
import { GraphicalPaletteModes } from "./graphical-palette-modes";
import { InkSamples } from "./ink-samples";
import { StatusPalettesBoard } from "./status-palettes-board";
import { TokenGrid } from "./token-grid";
import { TokenSwatch } from "./token-swatch";
import { TokenValues } from "./token-values";

const TokenGroupBlock = ({ group }: { group: TokenGroup }) => (
  <DesignSystemGroup id={group.id} title={group.title} note={group.note}>
    <TokenGrid tokens={group.tokens} />
    {group.inks && <InkSamples samples={group.inks} />}
  </DesignSystemGroup>
);

export const ColorsSection = () => (
  <DesignSystemSection
    id="couleurs"
    title="Couleurs"
    description="Les quatorze couleurs de Graphical, puis les rôles que .theme-lagon en tire, les signaux, les états de réservation, et ce qui reste hors des rôles. Chaque valeur est lue en direct : le mode sombre et l'éditeur la mettent à jour. Ce que Graphical génère autour est replié en bas."
  >
    <DesignSystemGroup
      id="couleurs-graphical"
      title="Palette Graphical"
      note="color-1 (Outremer, la seule couleur : ce qui est choisi ou mis en avant), neutral-1 à 10 (Pierre), success, warning, error. Le back-office ne lit qu'elles ou leurs mélanges ; la boutique jamais (ses jetons neutres et la couleur de la boutique)."
    >
      <GraphicalPaletteModes />
    </DesignSystemGroup>

    <div id="couleurs-roles" className="scroll-mt-20 space-y-xxl">
      {ROLE_GROUPS.map((group) => (
        <TokenGroupBlock key={group.title} group={group} />
      ))}
    </div>

    <TokenGroupBlock group={SIGNAL_GROUP} />

    {RESERVATION_GROUPS.map((group) => (
      <TokenGroupBlock key={group.title} group={group} />
    ))}

    <StatusPalettesBoard />

    {OTHER_COLOR_GROUPS.map((group) => (
      <TokenGroupBlock key={group.title} group={group} />
    ))}

    <DesignSystemGroup
      title="Réglages du thème"
      note="Ce que le thème règle sans être une couleur : l'anneau de focus, les surfaces en relief et en creux, les icônes. « non défini » : le thème déclare initial, le composant garde son défaut."
    >
      <TokenValues tokens={GRAPHICAL_SETTING_TOKENS} />
    </DesignSystemGroup>

    <details className="bg-card shadow-card corner-l">
      <summary className="hover:bg-accent cursor-pointer list-none corner-l px-xl py-l">
        <span className="text-body-l font-medium">Généré par Graphical</span>
        <span className="text-muted-foreground block text-body-s text-pretty">
          Les niveaux -translucent et -transparent de chaque couleur, les on-*, les --cte-* et les
          couleurs des composants Graphical : l'éditeur les dérive, l'app n'en lit que quelques-uns
          (neutral-10-transparent pour --accent). Cliquer pour déplier.
        </span>
      </summary>
      <div className="space-y-xxl px-xl pt-s pb-xl">
        <DesignSystemGroup
          title="Niveaux de chaque couleur"
          note="gui/themes.md note les exceptions : neutral-10-transparent, warning en sombre."
        >
          <div className="grid gap-x-xl gap-y-l sm:grid-cols-2 xl:grid-cols-3">
            {GRAPHICAL_COLORS.flatMap((color) =>
              GRAPHICAL_COLOR_LEVELS.map((level) => (
                <TokenSwatch key={`${color}${level}`} token={`--${color}${level}`} />
              )),
            )}
          </div>
        </DesignSystemGroup>
        {GENERATED_COLOR_GROUPS.map((group) => (
          <DesignSystemGroup key={group.title} title={group.title} note={group.note}>
            <TokenGrid tokens={group.tokens} />
          </DesignSystemGroup>
        ))}
      </div>
    </details>
  </DesignSystemSection>
);
