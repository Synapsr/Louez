import type { ReactNode } from "react";

import { Check, CirclePlus } from "lucide-react";
import { useTranslations } from "next-intl";

import { cn } from "@louez/utils";

/** Where a step stands: `done` (green check), `here` (the next move), `wait` (partner), `alert` (blocked). */
export type FeatureIntroStepStatus = "done" | "here" | "wait" | "alert";

export type FeatureIntroStep = {
  title: ReactNode;
  description: ReactNode;
  status?: FeatureIntroStepStatus;
  /** A short state under the step ("Complet", "À compléter"). */
  statusLabel?: ReactNode;
};

export type FeatureIntroTrustItem = {
  text: ReactNode;
  /** `cost`: what it costs or who pays, drawn with a plus instead of a check. */
  kind?: "check" | "cost";
};

export type FeatureIntroTag = {
  label: ReactNode;
  /** `accent` reads first (the plan, the obligation); `neutral` qualifies it. */
  tone?: "accent" | "neutral";
};

interface FeatureIntroProps {
  /** A `FeatureBanner`: where the setup stands, on top of the intro. */
  banner?: ReactNode;
  tags?: FeatureIntroTag[];
  title: ReactNode;
  description: ReactNode;
  /** Three short benefits, read in two seconds. */
  benefits: ReactNode[];
  /** The main action (a button), full width on a narrow card. */
  cta?: ReactNode;
  /** A line beside the action: its price, what it commits to. */
  ctaHint?: ReactNode;
  /** The feature's visual (a `FeatureVisual`): beside the copy, above it on a narrow card. */
  visual: ReactNode;
  /** A full-width band under the hero, when the first action is a field. */
  action?: ReactNode;
  /** How it works, two or three numbered steps; with statuses, the setup's progress. */
  steps?: FeatureIntroStep[];
  /** "Vous gardez la main": what stays in the merchant's control. */
  trust?: FeatureIntroTrustItem[];
  className?: string;
}

const STEP_NUMBER: Record<FeatureIntroStepStatus | "idle", string> = {
  idle: "bg-accent text-primary-ink",
  here: "bg-primary text-primary-foreground",
  done: "bg-success text-white",
  wait: "bg-badge-warning-background text-badge-warning-foreground",
  alert: "bg-destructive/12 text-destructive",
};

const STEP_LABEL: Record<FeatureIntroStepStatus, string> = {
  here: "text-primary-ink",
  done: "text-badge-success-foreground",
  wait: "text-badge-warning-foreground",
  alert: "text-destructive",
};

/**
 * The presentation of a feature that waits for the merchant to start, built
 * like a good product page: a promise, three benefits, one action, the
 * result shown, how it works, and what stays in their hands. Once the setup
 * has started, a banner on top says where it stands and the steps turn into
 * its progress.
 *
 * It sits directly on the page, no card around it, its content aligned with
 * the page's edge. Its layout follows its own width (`@container/feature`),
 * not the screen's: two columns from 640px, one below with the visual first.
 * `data-feature-intro` lets the settings page shell hide its heading while an
 * intro is shown: the intro's headline replaces it.
 */
export const FeatureIntro = ({
  banner,
  tags,
  title,
  description,
  benefits,
  cta,
  ctaHint,
  visual,
  action,
  steps,
  trust,
  className,
}: FeatureIntroProps) => {
  const t = useTranslations("dashboard.featureIntro");

  return (
    <div
      data-feature-intro=""
      className={cn(
        "@container/feature flex min-w-0 flex-col gap-6 @min-[40rem]/feature:gap-8",
        className,
      )}
    >
      {banner}

      <div
        className={cn(
          "grid grid-cols-[minmax(0,1fr)] gap-5",
          "@min-[40rem]/feature:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] @min-[40rem]/feature:items-center @min-[40rem]/feature:gap-8",
        )}
      >
        <div className="flex min-w-0 flex-col gap-2.5">
          {tags && tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {tags.map((tag, index) => (
                <span
                  key={index}
                  className={cn(
                    "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold",
                    tag.tone === "neutral"
                      ? "bg-well text-muted-foreground"
                      : "bg-accent text-primary-ink",
                  )}
                >
                  {tag.label}
                </span>
              ))}
            </div>
          )}

          <h3 className="text-[22px] leading-tight font-extrabold tracking-tight text-balance @min-[40rem]/feature:text-[26px]">
            {title}
          </h3>
          <p className="text-muted-foreground text-[14.5px] text-pretty">{description}</p>

          <ul className="mt-1 grid gap-1.5">
            {benefits.map((benefit, index) => (
              <li
                key={index}
                className="grid grid-cols-[20px_minmax(0,1fr)] items-start gap-2 text-sm font-semibold"
              >
                <span
                  aria-hidden="true"
                  className="bg-accent text-primary-ink mt-px grid size-5 place-items-center rounded-[7px]"
                >
                  <Check className="size-3" strokeWidth={3} />
                </span>
                {benefit}
              </li>
            ))}
          </ul>

          {(cta || ctaHint) && (
            <div className="mt-1.5 flex flex-wrap items-center gap-2.5 *:data-[slot=button]:w-full @min-[40rem]/feature:*:data-[slot=button]:w-auto">
              {cta}
              {ctaHint && <span className="text-muted-foreground text-[12.5px]">{ctaHint}</span>}
            </div>
          )}
        </div>

        <div className="-order-1 min-w-0 @min-[40rem]/feature:order-none">{visual}</div>
      </div>

      {action && (
        <div className="min-w-0">{action}</div>
      )}

      {steps && steps.length > 0 && (
        <ol
          className={cn(
            "grid grid-cols-[minmax(0,1fr)] gap-4 @min-[40rem]/feature:gap-6",
            // As many columns as steps, so two steps don't leave a gap.
            steps.length === 2
              ? "@min-[40rem]/feature:grid-cols-2"
              : "@min-[40rem]/feature:grid-cols-3",
          )}
        >
          {steps.map((step, index) => (
            <li
              key={index}
              aria-current={step.status === "here" ? "step" : undefined}
              className={cn(
                "grid grid-cols-[28px_minmax(0,1fr)] items-start gap-2.5",
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "grid size-6 place-items-center rounded-full text-xs font-extrabold tabular-nums",
                  STEP_NUMBER[step.status ?? "idle"],
                )}
              >
                {step.status === "done" ? (
                  <Check className="size-3" strokeWidth={3.5} />
                ) : (
                  index + 1
                )}
              </span>
              <div className="min-w-0">
                <p className="text-sm font-bold">{step.title}</p>
                <p className="text-muted-foreground text-[13px]">{step.description}</p>
                {step.status && step.statusLabel && (
                  <p className={cn("mt-0.5 text-[11.5px] font-extrabold", STEP_LABEL[step.status])}>
                    {step.statusLabel}
                  </p>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}

      {trust && trust.length > 0 && (
        <div className="bg-well/60 flex flex-col gap-2 rounded-2xl px-4 py-4 @min-[40rem]/feature:flex-row @min-[40rem]/feature:items-start @min-[40rem]/feature:gap-[18px] @min-[40rem]/feature:px-5">
          <p className="text-muted-foreground text-xs font-extrabold tracking-[0.04em] uppercase @min-[40rem]/feature:pt-0.5 @min-[40rem]/feature:whitespace-nowrap">
            {t("trustTitle")}
          </p>
          <ul className="grid grid-cols-[minmax(0,1fr)] gap-x-[18px] gap-y-1.5 @min-[40rem]/feature:flex-1 @min-[40rem]/feature:grid-cols-[repeat(auto-fit,minmax(180px,1fr))]">
            {trust.map((item, index) => (
              <li
                key={index}
                className="grid grid-cols-[18px_minmax(0,1fr)] items-start gap-2 text-[13.5px]"
              >
                {item.kind === "cost" ? (
                  <CirclePlus
                    aria-hidden="true"
                    className="text-primary-ink mt-0.5 size-4"
                    strokeWidth={2.4}
                  />
                ) : (
                  <Check
                    aria-hidden="true"
                    className="text-success mt-0.5 size-4"
                    strokeWidth={2.4}
                  />
                )}
                {item.text}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};
