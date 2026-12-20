import { cn } from "@louez/utils";

import { DesignSystemGroup } from "./design-system-group";
import { DesignSystemSection } from "./design-system-section";
import {
  EXTRA_FAMILIES,
  HEADING_SAMPLES,
  TRACKING_SAMPLES,
  TYPE_ROLES,
  WEIGHT_SAMPLES,
} from "./design-system.constants";
import { HeadingSample } from "./heading-sample";
import { LiveValue } from "./live-value";

export const TypographySection = () => (
  <DesignSystemSection
    id="typographie"
    title="Typographie"
    description="Trois rôles sur une échelle de sept pas. Sous chaque ligne : taille / interligne · approche · graisse, lus en direct."
  >
    {TYPE_ROLES.map((role) => (
      <DesignSystemGroup key={role.id} title={role.label} note={role.note}>
        <div className="bg-card shadow-card divide-y divide-border corner-l px-xl">
          {role.steps.map(({ step, className }) => (
            <div key={step} className="py-l">
              <LiveValue measure="text" className={className} label={className}>
                <p className="truncate">{role.sample}</p>
              </LiveValue>
            </div>
          ))}
        </div>
      </DesignSystemGroup>
    ))}

    <DesignSystemGroup
      title="Titres"
      note=".theme-lagon règle les vrais titres, quelles que soient leurs classes : h1 et h2 prennent --weight-display-medium et tracking-xs, h3 --weight-display-medium et tracking-s. Les classes ci-dessous (font-heavy compris) perdent donc graisse et approche."
    >
      <div className="bg-card shadow-card space-y-xl corner-l p-xl">
        {HEADING_SAMPLES.map((heading) => (
          <HeadingSample key={heading.level} level={heading.level} className={heading.className}>
            {heading.text}
          </HeadingSample>
        ))}
      </div>
    </DesignSystemGroup>

    <DesignSystemGroup
      title="Graisses"
      note="--weight-<rôle>-regular, -medium et -heavy, lues ci-dessous. Dans .theme-lagon, font-semibold lit --weight-body-heavy et font-bold la même graisse plus 60."
    >
      <div className="grid gap-l md:grid-cols-3">
        {TYPE_ROLES.map((role) => (
          <div key={role.id} className="bg-card shadow-card space-y-l corner-l p-xl">
            <p className="text-muted-foreground text-body-s">{role.label}</p>
            {WEIGHT_SAMPLES.map((weight) => (
              <LiveValue
                key={weight.label}
                measure="weight"
                className={cn(weight.classNames[role.id], "text-body-l")}
                label={weight.label}
                note={weight.note}
              >
                Réservation confirmée
              </LiveValue>
            ))}
          </div>
        ))}
      </div>
    </DesignSystemGroup>

    <DesignSystemGroup
      title="Approche"
      note="tracking-xs … tracking-xl, à combiner avec une taille."
    >
      <div className="bg-card shadow-card grid gap-l corner-l p-xl sm:grid-cols-2 xl:grid-cols-5">
        {TRACKING_SAMPLES.map((tracking) => (
          <LiveValue
            key={tracking.label}
            measure="tracking"
            className={cn(tracking.className, "text-body-l")}
            label={tracking.label}
          >
            Caution
          </LiveValue>
        ))}
      </div>
    </DesignSystemGroup>

    <DesignSystemGroup
      title="Autres familles"
      note="Hors des trois rôles, chargées par @font-face : font-urbanist (la police de reeent, sur la connexion depuis reeent et ses chiffres ; son nom, lui, est un logo dessiné, ReeentLogo) et font-brand (déclarée, plus employée par aucun composant). Famille · taille · graisse, lues en direct."
    >
      <div className="bg-card shadow-card grid gap-l corner-l p-xl sm:grid-cols-2">
        {EXTRA_FAMILIES.map((family) => (
          <LiveValue
            key={family.label}
            measure="family"
            className={cn(family.className, "text-body-xl")}
            label={family.label}
          >
            Encaissez en ligne
          </LiveValue>
        ))}
      </div>
    </DesignSystemGroup>
  </DesignSystemSection>
);
