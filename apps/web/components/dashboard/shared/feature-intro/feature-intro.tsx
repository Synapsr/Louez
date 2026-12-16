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
  /** What to do about it, under the state (a small button): "Reconnecter". */
  action?: ReactNode;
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
  /** Three short benefits, read in two seconds. Left out for a shorter intro. */
  benefits?: ReactNode[];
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
  /**
   * "list" (the default): numbered lines. "cards": one framed card per step,
   * a blocked one outlined in red, for a setup the merchant comes back to.
   */
  stepsLayout?: "list" | "cards";
  /** "Vous gardez la main": what stays in the merchant's control. */
  trust?: FeatureIntroTrustItem[];
  /**
   * How it works, as the copy's one list: numbered steps between the
   * description and the action, in place of the benefits and of the row of
   * steps under the hero, for an intro that keeps a single block of points.
   */
  inlineSteps?: Pick<FeatureIntroStep, "title" | "description">[];
  /** One quiet line under the action: what it costs, what stays reversible. */
  note?: ReactNode;
  className?: string;
}

const STEP_NUMBER: Record<FeatureIntroStepStatus | "idle", string> = {
  idle: "bg-accent text-primary-ink",
  here: "bg-primary text-primary-foreground",
  done: "bg-success text-white",
  wait: "bg-warning/10 text-warning-ink",
  alert: "bg-destructive/12 text-destructive",
};

const STEP_LABEL: Record<FeatureIntroStepStatus, string> = {
  here: "text-primary-ink",
  done: "text-reservation-confirmed-text",
  wait: "text-warning-ink",
  alert: "text-destructive",
};

/**
 * The presentation of a feature that waits for the merchant to start, built
 * like a good product page: a promise, three benefits, one action, the
 * result shown, how it works, and what stays in their hands. Once the setup
 * has started, a banner on top says where it stands and the steps turn into
 * its progress (or, as step cards, carry the state and its action themselves).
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
  stepsLayout = "list",
  trust,
  inlineSteps,
  note,
  className,
}: FeatureIntroProps) => {
  const t = useTranslations("dashboard.featureIntro");

  const details = (
    <>
      {steps && steps.length > 0 && (
        <ol
          className={cn(
            "grid grid-cols-[minmax(0,1fr)] gap-xl @min-[40rem]/feature:gap-xxl",
            stepsLayout === "cards" && "gap-l @min-[40rem]/feature:gap-l",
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
                "grid grid-cols-[28px_minmax(0,1fr)] items-start gap-l",
                stepsLayout === "cards" &&
                  "grid-cols-[minmax(0,1fr)] content-start gap-m corner-xl edge-s border-border p-l",
                stepsLayout === "cards" && step.status === "alert" && "border-destructive/60",
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "grid size-6 place-items-center corner-full text-body-s font-heavy tabular-nums",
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
                <p className="text-body-m font-heavy">{step.title}</p>
                <p className="text-muted-foreground text-body-m">{step.description}</p>
                {step.status && step.statusLabel && (
                  <p className={cn("mt-xxs text-body-s font-heavy", STEP_LABEL[step.status])}>
                    {step.statusLabel}
                  </p>
                )}
                {step.action && <div className="mt-m">{step.action}</div>}
              </div>
            </li>
          ))}
        </ol>
      )}

      {trust && trust.length > 0 && (
        <div
          className={cn(
            "flex flex-col gap-m",
            "corner-xl px-xl py-xl",
            "bg-muted/60",
            "@min-[40rem]/feature:flex-row @min-[40rem]/feature:items-start @min-[40rem]/feature:gap-xl @min-[40rem]/feature:px-xxl",
          )}
        >
          <p className="text-muted-foreground text-body-s font-heavy tracking-[0.04em] uppercase @min-[40rem]/feature:pt-xxs @min-[40rem]/feature:whitespace-nowrap">
            {t("trustTitle")}
          </p>
          <ul className="grid grid-cols-[minmax(0,1fr)] gap-x-xl gap-y-s @min-[40rem]/feature:flex-1 @min-[40rem]/feature:grid-cols-[repeat(auto-fit,minmax(180px,1fr))]">
            {trust.map((item, index) => (
              <li
                key={index}
                className="grid grid-cols-[18px_minmax(0,1fr)] items-start gap-m text-body-m"
              >
                {item.kind === "cost" ? (
                  <CirclePlus
                    aria-hidden="true"
                    className="text-primary-ink mt-xxs size-4"
                    strokeWidth={2.4}
                  />
                ) : (
                  <Check
                    aria-hidden="true"
                    className="text-success mt-xxs size-4"
                    strokeWidth={2.4}
                  />
                )}
                {item.text}
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );

  return (
    <div
      data-feature-intro=""
      className={cn(
        "@container/feature flex min-w-0 flex-col gap-xxl @min-[40rem]/feature:gap-[calc(var(--space-xxl)*4/3)]",
        className,
      )}
    >
      {banner}

      <div
        className={cn(
          "grid grid-cols-[minmax(0,1fr)] gap-xxl",
          "@min-[40rem]/feature:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] @min-[40rem]/feature:items-center @min-[40rem]/feature:gap-[calc(var(--space-xxl)*4/3)]",
        )}
      >
        <div data-feature-copy="" className="flex min-w-0 flex-col gap-l">
          {tags && tags.length > 0 && (
            <div className="flex flex-wrap gap-s">
              {tags.map((tag, index) => (
                <span
                  key={index}
                  className={cn(
                    "inline-flex items-center corner-full px-l py-xxs text-body-s font-heavy",
                    tag.tone === "neutral"
                      ? "bg-muted text-muted-foreground"
                      : "bg-accent text-primary-ink",
                  )}
                >
                  {tag.label}
                </span>
              ))}
            </div>
          )}

          <h3 className="text-body-xl font-heavy text-balance @min-[40rem]/feature:text-display-xxs">
            {title}
          </h3>
          <p className="text-muted-foreground text-body-m text-pretty">{description}</p>

          {benefits && benefits.length > 0 && (
            <ul className="mt-xs grid gap-s">
              {benefits.map((benefit, index) => (
                <li
                  key={index}
                  className="grid grid-cols-[20px_minmax(0,1fr)] items-start gap-m text-body-m font-heavy"
                >
                  <span
                    aria-hidden="true"
                    className="bg-accent text-primary-ink mt-px grid size-5 place-items-center corner-m"
                  >
                    <Check className="size-3" strokeWidth={3} />
                  </span>
                  {benefit}
                </li>
              ))}
            </ul>
          )}

          {inlineSteps && inlineSteps.length > 0 && (
            <ol className="mt-xs grid gap-m">
              {inlineSteps.map((step, index) => (
                <li key={index} className="grid grid-cols-[24px_minmax(0,1fr)] items-start gap-m">
                  <span
                    aria-hidden="true"
                    className="bg-accent text-primary-ink grid size-6 place-items-center corner-full text-body-s font-heavy tabular-nums"
                  >
                    {index + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="text-body-m font-heavy">{step.title}</p>
                    <p className="text-muted-foreground text-body-m">{step.description}</p>
                  </div>
                </li>
              ))}
            </ol>
          )}

          {(cta || ctaHint) && (
            <div className="mt-s flex flex-wrap items-center gap-l *:data-[slot=button]:w-full @min-[40rem]/feature:*:data-[slot=button]:w-auto">
              {cta}
              {ctaHint && <span className="text-muted-foreground text-body-s">{ctaHint}</span>}
            </div>
          )}
          {note && <p className="text-muted-foreground text-body-s text-pretty">{note}</p>}
        </div>

        <div className="-order-1 min-w-0 @min-[40rem]/feature:order-none">{visual}</div>
      </div>

      {action && <div className="min-w-0">{action}</div>}

      {details}
    </div>
  );
};
