import type { FeatureDemoConfig } from "@/components/landing-demos/feature-demo.types";

const firstRow = '[data-demo-target="inspection-row-0"]';
const secondRow = '[data-demo-target="inspection-row-1"]';

export const demo: FeatureDemoConfig = {
  actor: "owner",
  format: "phone",
  duration: 10000,
  cues: [
    { at: 400, selector: `${firstRow} [data-inspection-condition="ok"]` },
    { at: 1200, selector: `${firstRow} [data-inspection-condition="ok"]`, click: true },
    { at: 2200, selector: `${secondRow} [data-inspection-condition="wear"]` },
    { at: 3000, selector: `${secondRow} [data-inspection-condition="wear"]`, click: true },
    { at: 4200, selector: `${secondRow} textarea` },
    { at: 6400, selector: '[data-demo-target="inspection-complete"]' },
  ],
};
