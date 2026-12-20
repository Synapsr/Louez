import { CalendarCheck, CircleCheck, Sparkles } from "lucide-react";

import { IconTile, type IconTileProps } from "@louez/ui/components/icon-tile";

import { DesignSystemGroup } from "./design-system-group";
import { DesignSystemSpecimen } from "./design-system-specimen";

const SIZES = ["xs", "sm", "md", "lg", "xl", "2xl"] as const satisfies readonly NonNullable<
  IconTileProps["size"]
>[];

const TONES = [
  "neutral",
  "muted",
  "primary",
  "info",
  "success",
  "warning",
  "error",
  "pending",
  "progress",
  "submitted",
  "review",
] as const satisfies readonly NonNullable<IconTileProps["tone"]>[];

const VARIANTS = ["soft", "key", "solid"] as const satisfies readonly NonNullable<
  IconTileProps["variant"]
>[];

const CAPTION_CLASS = "text-muted-foreground font-data text-body-xs";

export const IconTileDemo = () => (
  <DesignSystemGroup
    id="composants-icon-tile"
    title="IconTile"
    note="L'icône d'une ligne, d'un état vide, d'un dialogue : plate, sans dôme. soft (lavis du ton), key (clé blanche, shadow-key, le ton ne colore que l'icône), solid (couleur pleine ; les tons de statut retombent sur soft). Décorative par défaut (aria-hidden)."
  >
    <DesignSystemSpecimen label="size : xs, sm, md, lg, xl, 2xl ; shape square puis round">
      {SIZES.map((size) => (
        <div key={size} className="flex flex-col items-center gap-s">
          <div className="flex items-center gap-s">
            <IconTile size={size} tone="primary">
              <CalendarCheck />
            </IconTile>
            <IconTile size={size} tone="primary" shape="round">
              <CalendarCheck />
            </IconTile>
          </div>
          <span className={CAPTION_CLASS}>{size}</span>
        </div>
      ))}
    </DesignSystemSpecimen>

    {VARIANTS.map((variant) => (
      <DesignSystemSpecimen key={variant} label={`variant="${variant}" : chaque ton`}>
        {TONES.map((tone) => (
          <div key={tone} className="flex flex-col items-center gap-s">
            <IconTile variant={variant} tone={tone}>
              {tone === "success" ? <CircleCheck /> : <Sparkles />}
            </IconTile>
            <span className={CAPTION_CLASS}>{tone}</span>
          </div>
        ))}
      </DesignSystemSpecimen>
    ))}
  </DesignSystemGroup>
);
