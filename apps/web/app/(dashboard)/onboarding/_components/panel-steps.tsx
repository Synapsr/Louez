import { IconTile } from "@louez/ui/components/icon-tile";

interface PanelStepsProps {
  steps: ReadonlyArray<{ key: string; title: string; detail?: string }>;
}

/**
 * Numbered steps joined by a thin line, shared by the side panels that explain
 * a sequence (activating Stripe, handling a booking request).
 */
export const PanelSteps = ({ steps }: PanelStepsProps) => (
  <ol className="space-y-zero">
    {steps.map((step, index) => (
      <li key={step.key} className="relative flex gap-l pb-xl last:pb-zero">
        {index < steps.length - 1 && (
          <span aria-hidden className="bg-border absolute start-3.75 top-8.5 bottom-0.5 w-0.5 corner-full" />
        )}
        {/* The tile holds the step's number, read as before (a list styled
            without markers does not announce its numbers). */}
        <IconTile
          aria-hidden={false}
          size="sm"
          shape="round"
          tone="primary"
          className="text-body-s font-heavy tabular-nums"
        >
          {index + 1}
        </IconTile>
        <div className="flex min-w-0 flex-col pt-xs text-body-m">
          <span className="font-medium">{step.title}</span>
          {step.detail && <span className="text-muted-foreground text-body-s">{step.detail}</span>}
        </div>
      </li>
    ))}
  </ol>
);
