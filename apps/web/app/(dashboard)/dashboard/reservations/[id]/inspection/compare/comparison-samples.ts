import type { ComponentProps } from "react";

import type { Locale } from "@/i18n/config";
import { createDemoPeriod } from "@/lib/landing-demos/fixtures";
import { createDemoInspectionComparison } from "@/lib/landing-demos/inspections";

import type { ComparisonView } from "./comparison-view";

type Comparison = ComponentProps<typeof ComparisonView>;
type Inspection = NonNullable<Comparison["departure"]>;

/**
 * Development only: the comparison page's states (`DevStatesMenu`), from the
 * landing demo's family hire (four items, their photos), changed to show
 * each case: no change, a damage, one side missing or still open, no photo.
 */
export const COMPARISON_DEV_LABELS = {
  noChanges: "Both done, no change",
  changes: "Both done, a damage",
  departureOnly: "Departure only",
  returnOnly: "Return only",
  returnDraft: "Return in progress",
  noPhotos: "No photos, no notes",
};

export type ComparisonDevState = keyof typeof COMPARISON_DEV_LABELS | "real";

const withoutDamage = (inspection: Inspection): Inspection => ({
  ...inspection,
  hasDamage: false,
  items: inspection.items.map((item) => ({ ...item, condition: "good", notes: null })),
});

const bare = (inspection: Inspection): Inspection => ({
  ...inspection,
  notes: null,
  items: inspection.items.map((item) => ({ ...item, notes: null, photos: [] })),
});

/** The two sides for a dev state; null for the real data. */
export const comparisonSample = (
  state: ComparisonDevState,
  locale: Locale,
): Pick<Comparison, "departure" | "return_"> | null => {
  if (state === "real") return null;
  const demo = createDemoInspectionComparison(createDemoPeriod(), locale);
  const departure = demo.departure!;
  const back = demo.return_!;
  switch (state) {
    case "noChanges":
      return { departure, return_: withoutDamage(back) };
    case "changes":
      return { departure, return_: back };
    case "departureOnly":
      return { departure, return_: null };
    case "returnOnly":
      return { departure: null, return_: back };
    case "returnDraft":
      return {
        departure,
        return_: { ...withoutDamage(back), status: "draft", hasSignature: false, signedAt: null },
      };
    case "noPhotos":
      return { departure: bare(departure), return_: bare(withoutDamage(back)) };
  }
};
