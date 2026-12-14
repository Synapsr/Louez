import type { FeatureDemoConfig } from "@/components/landing-demos/feature-demo.types";

const firstRow = '[data-demo-target="inspection-row-0"]';

export const demo: FeatureDemoConfig = {
  actor: "owner",
  format: "phone",
  duration: 9400,
  cues: [
    { at: 300, selector: `${firstRow} [data-inspection-condition="wear"]` },
    { at: 1100, selector: `${firstRow} [data-inspection-condition="wear"]`, click: true },
    { at: 1400, selector: '[data-demo-target="inspection-item-notes"]' },
    { at: 2400, selector: '[data-demo-target="inspection-signature-canvas"]' },
    {
      at: 3200,
      selector: '[data-demo-target="inspection-signature-canvas"]',
      draw: { duration: 800 },
    },
    { at: 4200, selector: '[data-demo-target="inspection-signature-confirmation"]' },
    { at: 5000, selector: '[data-demo-target="inspection-signature-confirmation"]', click: true },
    { at: 5800, selector: '[data-demo-target="inspection-complete"]' },
    { at: 6600, selector: '[data-demo-target="inspection-complete"]', click: true },
    { at: 7000, selector: '[data-demo-target="inspection-result"]' },
  ],
};
