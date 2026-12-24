import type { FeatureDemoConfig } from "@/components/landing-demos/feature-demo.types";

const firstRow = '[data-demo-target="inspection-row-0"]';

export const demo: FeatureDemoConfig = {
  actor: "owner",
  format: "phone",
  duration: 6400,
  cues: [
    { at: 300, selector: `${firstRow} [data-inspection-condition="wear"]` },
    { at: 1100, selector: `${firstRow} [data-inspection-condition="wear"]`, click: true },
    { at: 1400, selector: '[data-demo-target="inspection-item-notes"]' },
    { at: 2600, selector: '[data-demo-target="inspection-complete"]' },
    { at: 3400, selector: '[data-demo-target="inspection-complete"]', click: true },
    { at: 3800, selector: '[data-demo-target="inspection-result"]' },
  ],
};
