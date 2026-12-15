"use client";

import { useId } from "react";

import Image from "next/image";

import { useTranslations } from "next-intl";

import { ReeentLogo } from "@/components/shared/reeent-logo";

import { LoginReeentJoinStep } from "./login-reeent-join-step";
import { LoginReeentLaunchOffer } from "./login-reeent-launch-offer";

export interface ReeentLaunchCohort {
  remaining: number;
  total: number;
}

/** The steps to join reeent, the first being where the visitor stands; staggered tiles. */
const JOIN_STEPS = [
  { key: "account", className: undefined },
  { key: "checklist", className: "ms-2 lg:ms-14 lg:max-w-[calc(100%-3.5rem)]" },
  { key: "online", className: "ms-5 lg:max-w-[calc(100%-1.25rem)]" },
] as const;

interface LoginReeentJoinPanelProps {
  /** The launch cohort's seats, or null when the instance makes no billing promise. */
  cohort: ReeentLaunchCohort | null;
}

/**
 * The sign-in's photo panel for loueurs sent by reeent: how joining works and the
 * launch offer, in place of Louez's reviews and figures.
 */
export const LoginReeentJoinPanel = ({ cohort }: LoginReeentJoinPanelProps) => {
  const t = useTranslations("auth.reeentJoin");
  const eyebrowId = useId();

  return (
    <aside
      aria-labelledby={eyebrowId}
      className="bg-reeent-ink font-urbanist relative mx-2.5 mt-1.5 mb-3 overflow-hidden rounded-[28px] leading-[normal] font-[520] text-white lg:m-3 lg:rounded-[32px]"
    >
      {/* reeent's kayak photo, in portrait: on a computer,
          the page's largest paint. */}
      <Image
        src="/images/reeent/rejoindre-kayak.jpg"
        alt=""
        fill
        loading="eager"
        sizes="(min-width: 1024px) 50vw, 100vw"
        className="object-cover"
      />
      <span
        aria-hidden="true"
        className="absolute inset-0 bg-[linear-gradient(180deg,--theme(--color-reeent-ink/62%)_0%,--theme(--color-reeent-ink/25%)_40%,--theme(--color-reeent-ink/35%)_70%,--theme(--color-reeent-ink/72%)_100%)]"
      />
      <div className="relative flex h-full flex-col justify-between gap-[150px] px-[18px] pt-8 pb-5 lg:gap-10 lg:px-12 lg:pt-14 lg:pb-12">
        <div className="flex flex-col gap-3.5">
          <p id={eyebrowId} className="text-[15px] font-semibold text-white/86">
            {t.rich("eyebrow", {
              reeent: () => (
                <ReeentLogo className="inline-block h-4 w-[70px] align-[-2px] text-white" />
              ),
            })}
          </p>
          <h2 className="max-w-[460px] text-[27px] leading-[1.06] font-semibold tracking-[-0.03em] text-shadow-[0_1px_18px_--theme(--color-reeent-ink/35%)] lg:text-[40px]">
            {t("title")}
          </h2>
        </div>

        <ol className="flex flex-col gap-3">
          {JOIN_STEPS.map((step, index) => (
            <LoginReeentJoinStep
              key={step.key}
              number={index + 1}
              title={t(`steps.${step.key}.title`)}
              description={t(`steps.${step.key}.description`)}
              currentLabel={index === 0 ? t("youAreHere") : undefined}
              className={step.className}
            />
          ))}
        </ol>

        {/* The offer is a billing promise and a live count: nothing to show once it is full. */}
        {cohort && cohort.remaining > 0 ? (
          <LoginReeentLaunchOffer remaining={cohort.remaining} total={cohort.total} />
        ) : null}
      </div>
    </aside>
  );
};
