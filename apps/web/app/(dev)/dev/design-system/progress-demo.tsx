"use client";

import { Progress } from "@louez/ui";
import {
  Meter,
  MeterIndicator,
  MeterLabel,
  MeterTrack,
  MeterValue,
} from "@louez/ui/components/meter";

import { useFormatLocale } from "@/hooks/use-format-locale";

import { DesignSystemGroup } from "./design-system-group";
import { DesignSystemSpecimen } from "./design-system-specimen";

const TONES = ["default", "success", "warning", "error", "info"] as const;
const SIZES = ["xs", "sm", "md"] as const;

const CAPTION_CLASS = "text-muted-foreground font-data text-body-xs";

export const ProgressDemo = () => {
  // Base UI formats the value in the runtime locale unless told (see DataDisplayDemo).
  const { intl: formatLocale } = useFormatLocale();

  return (
    <DesignSystemGroup
      id="composants-progress"
      title="Progress, Meter"
      note="Progress dit où en est une tâche (value null : indéterminée, la barre respire) ; segments la découpe en étapes, value compte alors les segments. Meter mesure une quantité dans une plage (crédits du mois, stockage). tone : default, success, warning, error, info ; size : xs, sm, md."
    >
      <DesignSystemSpecimen label="tone × size" className="grid gap-xl sm:grid-cols-3">
        {SIZES.map((size) => (
          <div key={size} className="space-y-l">
            <p className={CAPTION_CLASS}>{`size="${size}"`}</p>
            {TONES.map((tone) => (
              <Progress
                key={tone}
                tone={tone}
                size={size}
                value={tone === "default" ? 35 : 70}
                locale={formatLocale}
                aria-label={`Progression (${tone}, ${size})`}
              />
            ))}
          </div>
        ))}
      </DesignSystemSpecimen>

      <DesignSystemSpecimen
        label="segments (2 sur 4, 4 sur 4), indéterminée, indéterminée segmentée"
        className="grid gap-xl sm:grid-cols-2"
      >
        <Progress segments={4} value={2} locale={formatLocale} aria-label="Étape 2 sur 4" />
        <Progress
          segments={4}
          value={4}
          tone="success"
          locale={formatLocale}
          aria-label="Étapes terminées"
        />
        <Progress value={null} locale={formatLocale} aria-label="Import en cours" />
        <Progress
          segments={3}
          value={null}
          size="md"
          locale={formatLocale}
          aria-label="Préparation en cours"
        />
      </DesignSystemSpecimen>

      <DesignSystemSpecimen
        label="Meter : défaut, avec libellé et valeur, ton warning"
        className="grid gap-xl sm:grid-cols-3"
      >
        <Meter value={40} locale={formatLocale} aria-label="Stockage utilisé" />
        <Meter value={62} locale={formatLocale}>
          <div className="flex items-center justify-between gap-m text-body-s">
            <MeterLabel>Crédits IA du mois</MeterLabel>
            <MeterValue />
          </div>
          <MeterTrack>
            <MeterIndicator />
          </MeterTrack>
        </Meter>
        <Meter value={92} tone="warning" size="md" locale={formatLocale}>
          <div className="flex items-center justify-between gap-m text-body-s">
            <MeterLabel>SMS restants</MeterLabel>
            <MeterValue />
          </div>
          <MeterTrack>
            <MeterIndicator />
          </MeterTrack>
        </Meter>
      </DesignSystemSpecimen>
    </DesignSystemGroup>
  );
};
