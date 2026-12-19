"use client";

import { useTheme } from "next-themes";

import { cn } from "@louez/utils";

import { ELEVATION_STEPS, KEY_SHADOW_STEP } from "./design-system.constants";
import { LiveValue } from "./live-value";

type Scope = { id: string; label: string; className: string; note?: string };

// A scope is a class on the panel: `light` re-declares the storefront's day tokens, `light dark`
// its night ones (the storefront's <html> wears :root and .dark together), `dark theme-lagon`
// the back office by night. The back office by day lives on :root only (Graphical's light
// colours), so it is shown as the page itself, in light mode.
const LAGON_DAY: Scope = {
  id: "lagon-light",
  label: "Back-office · jour",
  className: "",
  note: "Graphical s, m, l sous un filet d'un demi-pixel.",
};
const LAGON_NIGHT: Scope = {
  id: "lagon-dark",
  label: "Back-office · nuit",
  className: "dark theme-lagon",
  note: "Écrites à la main : la nuit demande 60 à 75 % d'opacité.",
};
const STOREFRONT_SCOPES: readonly Scope[] = [
  { id: "storefront-light", label: "Boutique · jour", className: "light" },
  { id: "storefront-dark", label: "Boutique · nuit", className: "light dark" },
];

const ScopePanel = ({ scope }: { scope: Scope }) => (
  <div className={cn("bg-background text-foreground space-y-l corner-l p-xl", scope.className)}>
    <div className="space-y-xxs">
      <p className="text-body-m font-medium">{scope.label}</p>
      {scope.note && <p className="text-muted-foreground text-body-xs">{scope.note}</p>}
    </div>
    <div className="grid gap-xl sm:grid-cols-2">
      {[...ELEVATION_STEPS, KEY_SHADOW_STEP].map((step) => (
        <LiveValue
          key={step.label}
          measure="boxShadow"
          className={cn("bg-card h-14 corner-l", step.className)}
          label={step.label}
          note={step.note}
        />
      ))}
    </div>
  </div>
);

/** The five levels (and the key) in each scope and mode, measured live. */
export const ElevationScopes = () => {
  const { resolvedTheme } = useTheme();
  const pageIsDark = resolvedTheme === "dark";

  return (
    <div className="grid gap-l xl:grid-cols-2">
      {pageIsDark ? (
        <div className="bg-muted text-muted-foreground flex items-center corner-l p-xl text-body-s">
          Back-office · jour : passez la page en clair pour le voir (Graphical n'écrit ses couleurs
          claires que sur :root).
        </div>
      ) : (
        <ScopePanel scope={LAGON_DAY} />
      )}
      <ScopePanel scope={LAGON_NIGHT} />
      {STOREFRONT_SCOPES.map((scope) => (
        <ScopePanel key={scope.id} scope={scope} />
      ))}
    </div>
  );
};
