import type { InkSample } from "./design-system.constants";
import { LiveValue } from "./live-value";

/** Utility classes painted on samples, each color read live, two per row. */
export const InkSamples = ({ samples }: { samples: readonly InkSample[] }) => (
  <div className="bg-card shadow-card grid gap-l corner-l p-xl sm:grid-cols-2">
    {samples.map((sample) => (
      <LiveValue
        key={sample.label}
        measure={sample.measure}
        className={sample.className}
        label={sample.label}
        note={sample.note}
      >
        {sample.text}
      </LiveValue>
    ))}
  </div>
);
