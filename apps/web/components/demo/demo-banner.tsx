"use client";

import { ArrowUpRight } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";

import { trackDemoStep } from "./track-demo-step";

/**
 * The one-line bar across the top of a demo store's dashboard, above the
 * sidebar and the header, on every page: it is a demonstration, for how long,
 * a way to its storefront, and the sign-up. Narrow screens keep the sign-up.
 */
export function DemoBanner({
  storefrontUrl,
  signupUrl,
  hoursLeft,
}: {
  storefrontUrl: string;
  signupUrl: string;
  /** Whole hours before the store is erased; null when unknown. */
  hoursLeft: number | null;
}) {
  const t = useTranslations("demo.banner");
  const line =
    hoursLeft === null
      ? t("line")
      : hoursLeft < 1
        ? t("lineSoon")
        : t("lineHours", { hours: hoursLeft });

  return (
    <div
      role="region"
      aria-label={t("short")}
      className="relative z-30 flex h-10 shrink-0 items-center gap-l edge-b-s border-inverse-foreground/10 bg-inverse px-l text-inverse-foreground sm:px-xl"
    >
      <p className="min-w-0 flex-1 truncate text-body-m text-inverse-foreground/75">
        <span className="sm:hidden">{t("short")}</span>
        <span className="hidden sm:inline">{line}</span>
      </p>
      <a
        href={storefrontUrl}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => trackDemoStep("storefront_opened")}
        className="hidden shrink-0 items-center gap-xs text-body-m text-inverse-foreground/75 transition-colors hover:text-inverse-foreground md:inline-flex"
      >
        {t("openStorefront")}
        <ArrowUpRight className="size-3.5" aria-hidden />
      </a>
      <Button variant="inverse" size="xs" className="shrink-0" render={<a href={signupUrl} />}>
        <span className="sm:hidden">{t("signupShort")}</span>
        <span className="hidden sm:inline">{t("signup")}</span>
      </Button>
    </div>
  );
}
