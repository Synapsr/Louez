import { cn } from "@louez/utils";

import { DesignSystemGroup } from "./design-system-group";
import { DesignSystemSection } from "./design-system-section";
import {
  CORNER_STEPS,
  DIRECTIONAL_CORNERS,
  DIRECTIONAL_EDGES,
  EDGE_STEPS,
  GRAPHICAL_OTHER_SHADOW_STEPS,
  GRAPHICAL_SHADOW_STEPS,
  LEGACY_RADIUS_STEPS,
  LEGACY_SHADOW_STEPS,
  SHADOW_EXCEPTIONS,
  SHADOW_TO_MIGRATE,
} from "./design-system.constants";
import { ElevationScopes } from "./elevation-scopes";
import { LiveValue } from "./live-value";

const RADIUS_GRID_CLASS =
  "bg-card shadow-card grid grid-cols-2 gap-l corner-l p-xl sm:grid-cols-4 xl:grid-cols-7";
const SHADOW_GRID_CLASS = "bg-muted grid gap-xxl corner-l p-xxl sm:grid-cols-2 xl:grid-cols-3";

export const ShapesSection = () => (
  <DesignSystemSection
    id="formes"
    title="Arrondis, bordures, ombres"
    description="corner-* et edge-* (Graphical), l'échelle d'élévation en cinq niveaux, puis ce qui reste hors échelle. La couleur d'un trait reste border-*."
  >
    <DesignSystemGroup
      title="Arrondis"
      note="corner-* lit --radius-* de Graphical ; --radius suit --radius-m. Les rounded-* de Tailwind ont leur propre échelle, mesurée plus bas."
    >
      <div className={RADIUS_GRID_CLASS}>
        {CORNER_STEPS.map((step) => (
          <LiveValue
            key={step.label}
            measure="radius"
            className={cn("bg-muted size-16 edge-s border-border", step.className)}
            label={step.label}
            note={step.note}
          />
        ))}
      </div>
    </DesignSystemGroup>

    <DesignSystemGroup title="Bordures">
      <div className="bg-card shadow-card grid grid-cols-2 gap-l corner-l p-xl sm:grid-cols-4">
        {EDGE_STEPS.map((step) => (
          <LiveValue
            key={step.label}
            measure="borderWidth"
            className={cn("bg-background h-16 corner-m", step.className)}
            label={step.label}
          />
        ))}
      </div>
    </DesignSystemGroup>

    <DesignSystemGroup
      title="Un côté, un coin"
      note="Les variantes directionnelles : corner-t/b/l/r et corner-tl/tr/bl/br, edge-t/b/l/r/x/y, à chaque pas. Valeurs dans l'ordre de border-radius et border-width."
    >
      <div className="bg-card shadow-card grid grid-cols-2 gap-l corner-l p-xl sm:grid-cols-3 xl:grid-cols-6">
        {DIRECTIONAL_CORNERS.map((step) => (
          <LiveValue
            key={step.label}
            measure="corners"
            className={cn("bg-muted size-16 edge-s border-border", step.className)}
            label={step.label}
          />
        ))}
        {DIRECTIONAL_EDGES.map((step) => (
          <LiveValue
            key={step.label}
            measure="edges"
            className={cn("bg-background border-foreground h-16", step.className)}
            label={step.label}
          />
        ))}
      </div>
    </DesignSystemGroup>

    <DesignSystemGroup
      title="Élévation : cinq niveaux"
      note="shadow-none, shadow-hairline (et son survol), shadow-card, shadow-raised, shadow-overlay ; shadow-key, la clé blanche d'IconTile key, DialogIcon et StatusCover, est la seule exception. Jamais une bordure avec shadow-card : le filet est déjà l'ombre. Mesurées en direct dans chaque portée."
    >
      <ElevationScopes />
    </DesignSystemGroup>

    <DesignSystemGroup
      title="Ombres de Graphical"
      note="Les entrées du back-office de jour, réglées dans le panneau Shadows de l'éditeur (aujourd'hui s 0 1 2 à 5 %, m 0 8 24 -10 à 14 %, l 0 28 70 -24 à 28 % ; lues en direct dessous). Ses autres ombres générées ne sont lues nulle part dans l'app."
    >
      <div className={SHADOW_GRID_CLASS}>
        {GRAPHICAL_SHADOW_STEPS.map((step) => (
          <LiveValue
            key={step.label}
            measure="boxShadow"
            className={cn("bg-card h-20 corner-l", step.className)}
            label={step.label}
            note={step.note}
          />
        ))}
      </div>
      <details className="bg-card shadow-card corner-l">
        <summary className="hover:bg-accent text-muted-foreground cursor-pointer list-none corner-l px-xl py-m text-body-s">
          Autres ombres générées ({GRAPHICAL_OTHER_SHADOW_STEPS.length})
        </summary>
        <div className="grid gap-xxl p-xxl sm:grid-cols-2 xl:grid-cols-3">
          {GRAPHICAL_OTHER_SHADOW_STEPS.map((step) => (
            <LiveValue
              key={step.label}
              measure="boxShadow"
              className={cn("bg-card h-16 corner-l", step.className)}
              label={step.label}
            />
          ))}
        </div>
      </details>
    </DesignSystemGroup>

    <DesignSystemGroup
      title="Exceptions documentées"
      note="Hors échelle exprès (globals.css, en tête des jetons). Le focus et la sélection sont des anneaux, pas de l'élévation."
    >
      <ul className="bg-card shadow-card divide-y divide-border corner-l">
        {SHADOW_EXCEPTIONS.map((exception) => (
          <li key={exception.name} className="space-y-xxs px-xl py-m">
            <p className="text-body-m font-medium">{exception.name}</p>
            <p className="text-muted-foreground text-body-s text-pretty">{exception.where}</p>
          </li>
        ))}
      </ul>
    </DesignSystemGroup>

    <DesignSystemGroup
      title={`À migrer · ${SHADOW_TO_MIGRATE.reduce((total, item) => total + item.count, 0)}`}
      note="Ce qui reste hors échelle et devrait y passer, compté le 10 déc. 2026 (hors cette page). L'échelle Tailwind est mesurée dessous pour comparer."
    >
      <ul className="bg-card shadow-card divide-y divide-border corner-l">
        {SHADOW_TO_MIGRATE.map((item) => (
          <li key={item.name} className="flex gap-l px-xl py-m">
            <span className="font-display text-display-xxs w-8 shrink-0 font-medium tabular-nums">
              {item.count}
            </span>
            <span className="min-w-0 space-y-xxs">
              <span className="text-body-m block font-medium">{item.name}</span>
              <span className="text-muted-foreground block text-body-s text-pretty">
                {item.where}
              </span>
            </span>
          </li>
        ))}
      </ul>
      <div className={SHADOW_GRID_CLASS}>
        {LEGACY_SHADOW_STEPS.map((step) => (
          <LiveValue
            key={step.label}
            measure="boxShadow"
            className={cn("bg-card h-20 corner-l", step.className)}
            label={step.label}
            note={step.note}
          />
        ))}
      </div>
    </DesignSystemGroup>

    <DesignSystemGroup
      title="Héritage Tailwind : arrondis"
      note="rounded-* (tirés de --radius dans @louez/ui), encore employés à côté de corner-*. À ramener sur les pas du thème."
    >
      <div className={RADIUS_GRID_CLASS}>
        {LEGACY_RADIUS_STEPS.map((step) => (
          <LiveValue
            key={step.label}
            measure="radius"
            className={cn("bg-muted size-16 edge-s border-border", step.className)}
            label={step.label}
          />
        ))}
      </div>
    </DesignSystemGroup>
  </DesignSystemSection>
);
