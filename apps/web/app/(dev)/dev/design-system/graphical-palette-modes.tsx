"use client";

import { useLayoutEffect, useState } from "react";

import { GRAPHICAL_COLORS } from "./design-system.constants";
import { TokenSwatch } from "./token-swatch";
import { useThemeRevision } from "./use-theme-revision";

type ModeValues = { light: Record<string, string>; dark: Record<string, string> };

// Graphical writes its light colours on `:root` and its dark ones on `.dark .theme-lagon,
// .dark.theme-lagon` (graphical/generated/theme.css, or the editor's live <style>). A light
// value cannot be painted inside a dark page (it only lives on :root), so both are read from
// the stylesheets, the later rule winning as in the cascade.
const readModes = (): ModeValues => {
  const values: ModeValues = { light: {}, dark: {} };
  const visit = (rules: CSSRuleList) => {
    for (const rule of Array.from(rules)) {
      if (rule instanceof CSSStyleRule) {
        const selectors = rule.selectorText.split(",").map((selector) => selector.trim());
        const target =
          selectors.length === 1 && selectors[0] === ":root"
            ? values.light
            : selectors.includes(".dark.theme-lagon")
              ? values.dark
              : null;
        if (!target) continue;
        for (const color of GRAPHICAL_COLORS) {
          const value = rule.style.getPropertyValue(`--${color}`).trim();
          if (value) target[color] = value;
        }
      } else if ("cssRules" in rule) {
        visit((rule as CSSGroupingRule).cssRules);
      }
    }
  };
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      visit(sheet.cssRules);
    } catch {
      // A cross-origin sheet hides its rules; Graphical's are same-origin.
    }
  }
  return values;
};

const Chip = ({ value }: { value: string | undefined }) => (
  <span className="flex min-w-0 items-center gap-s">
    <span
      className="size-6 shrink-0 corner-s shadow-[inset_0_0_0_var(--border-s)_var(--border)]"
      style={{ background: value }}
    />
    <span className="text-muted-foreground truncate font-data text-body-xs">{value ?? "…"}</span>
  </span>
);

/** The fourteen colours: live in the page's mode, then as declared for light and dark. */
export const GraphicalPaletteModes = () => {
  const revision = useThemeRevision();
  const [modes, setModes] = useState<ModeValues | null>(null);

  useLayoutEffect(() => {
    // Syncing with the DOM: the stylesheets are only readable in the browser.
    setModes(readModes());
  }, [revision]);

  return (
    <div className="bg-card shadow-card overflow-x-auto corner-l">
      <table className="w-full min-w-[34rem] text-start">
        <thead>
          <tr className="text-muted-foreground font-data text-body-xs">
            <th className="px-xl py-m text-start font-regular">Couleur, mode de la page</th>
            <th className="px-l py-m text-start font-regular">Clair (:root)</th>
            <th className="px-l py-m text-start font-regular">Sombre (.dark.theme-lagon)</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {GRAPHICAL_COLORS.map((color) => (
            <tr key={color}>
              <td className="px-xl py-s">
                <TokenSwatch token={`--${color}`} />
              </td>
              <td className="px-l py-s">
                <Chip value={modes?.light[color]} />
              </td>
              <td className="px-l py-s">
                <Chip value={modes?.dark[color]} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
