"use client";

import { useSyncExternalStore } from "react";

import { Popover, PopoverPopup, PopoverTrigger } from "@louez/ui";
import { SegmentedControl, SegmentedControlItem } from "@louez/ui/components/segmented-control";
import { cn } from "@louez/utils";

import {
  REAL_SCENARIO,
  SCENARIO_PRESETS,
  SCENARIO_SECTIONS,
  countForced,
  isPresetApplied,
  parseScenario,
  readScenarioSnapshot,
  serverScenarioSnapshot,
  subscribeScenario,
  writeScenario,
  type NewReservationScenario,
} from "./new-reservation-scenarios";

/** The dev tools' ink pill (as the status palette tag). */
const PILL_CLASS =
  "bg-foreground text-background corner-full px-m py-xxs font-data text-body-xs opacity-80 hover:opacity-100";

/**
 * Development only, in the header of « Nouvelle réservation » (page.tsx
 * mounts it behind NODE_ENV): a pill opening the states the page can take —
 * delivery, pickup places, taxes, insurance, opening hours, customers —
 * presets first, then each setting. The form below starts again with the
 * chosen state (new-reservation-scenario-host.tsx); « Boutique réelle »
 * returns to the store's settings. Kept in this browser only.
 */
export const NewReservationScenarioPicker = () => {
  const snapshot = useSyncExternalStore(
    subscribeScenario,
    readScenarioSnapshot,
    serverScenarioSnapshot,
  );
  const scenario = parseScenario(snapshot);
  const forced = countForced(scenario);

  const set = (patch: Partial<NewReservationScenario>) => writeScenario({ ...scenario, ...patch });

  return (
    <Popover>
      <PopoverTrigger
        className={PILL_CLASS}
        title="États de la page, en développement : forcer les réglages de la boutique"
        data-attr="dev-new-reservation-scenarios"
      >
        {forced === 0 ? "États : boutique réelle" : `États : ${forced} réglage${forced > 1 ? "s" : ""} forcé${forced > 1 ? "s" : ""}`}{" "}
        ▾
      </PopoverTrigger>
      <PopoverPopup
        align="end"
        className="w-[min(30rem,calc(100vw-2rem))]"
      >
        <div className="space-y-l p-m">
          <div className="flex items-center justify-between gap-m">
            <p className="font-data text-body-xs text-muted-foreground">
              Dev · rien n'est enregistré, la création lit toujours la vraie boutique
            </p>
            <button
              type="button"
              className={cn(PILL_CLASS, forced === 0 && "opacity-40")}
              disabled={forced === 0}
              onClick={() => writeScenario(REAL_SCENARIO)}
            >
              Boutique réelle
            </button>
          </div>

          <div className="flex flex-wrap gap-xxs">
            {SCENARIO_PRESETS.map((preset) => {
              const applied = isPresetApplied(scenario, preset.patch);
              return (
                <button
                  key={preset.label}
                  type="button"
                  aria-pressed={applied}
                  onClick={() => set(preset.patch)}
                  className={cn(
                    "corner-full px-m py-xxs text-body-xs font-medium shadow-hairline transition-colors",
                    applied
                      ? "bg-foreground text-background"
                      : "bg-card text-foreground hover:bg-muted",
                  )}
                >
                  {applied && "✓ "}
                  {preset.label}
                </button>
              );
            })}
          </div>

          {SCENARIO_SECTIONS.map((section) => (
            <section key={section.title} className="space-y-s">
              <p className="text-body-s font-heavy">{section.title}</p>
              {section.controls.map((item) => (
                <div key={item.key} className="space-y-xxs">
                  <p
                    className={cn(
                      "text-body-xs",
                      scenario[item.key] === "real" ? "text-muted-foreground" : "font-medium",
                    )}
                  >
                    {item.label}
                  </p>
                  <SegmentedControl
                    size="sm"
                    fullWidth
                    value={scenario[item.key]}
                    onValueChange={(value) =>
                      set({ [item.key]: value } as Partial<NewReservationScenario>)
                    }
                  >
                    {item.options.map((option) => (
                      <SegmentedControlItem
                        key={String(option.value)}
                        value={option.value}
                        className="px-xs"
                      >
                        {option.label}
                      </SegmentedControlItem>
                    ))}
                  </SegmentedControl>
                </div>
              ))}
            </section>
          ))}
        </div>
      </PopoverPopup>
    </Popover>
  );
};
