"use client";

import { ArrowUpRight, ChevronsUpDown, LogOut } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";

import { trackDemoStep } from "./track-demo-step";

type DemoBannerProps = { signupUrl: string } & (
  | { storefrontUrl: string; hoursLeft: number | null }
  | { appUrl: string }
  | {
      pickerUrl: string;
      owner: boolean;
      onSwitch: () => void;
      onSignup: () => void;
      onExit: () => void;
      onChangeTrade: () => void;
    }
);

/** Keep the same 40px bar on both sides. The fixed dashboard sidebar starts just below it. */
export const DemoBanner = ({ signupUrl, ...side }: DemoBannerProps) => {
  const t = useTranslations("demo.banner");
  const picker = useTranslations("demo.browser");
  const browser = "onSwitch" in side;
  const storefront = browser ? !side.owner : "appUrl" in side;
  const switchLabel = storefront ? t("openDashboard") : t("openStorefront");
  const detail = storefront
    ? t("simulated")
    : !("hoursLeft" in side) || side.hoursLeft === null
      ? t("sample")
      : side.hoursLeft < 1
        ? t("expiresSoon")
        : t("expires", { hours: side.hoursLeft });

  const exit = (
    <>
      <LogOut aria-hidden className="size-4" />
      <span className="hidden lg:inline">{t("exit")}</span>
    </>
  );
  const exitProps = {
    title: t("exit"),
    "aria-label": t("exit"),
    className: "flex h-9 min-w-6 shrink-0 items-center justify-center gap-s hover:underline",
  };
  return (
    <div
      data-slot={storefront ? "demo-store-banner" : "demo-banner"}
      role="region"
      aria-label={t("short")}
      className="relative z-30 flex h-10 shrink-0 items-center gap-m bg-inverse px-m text-body-s text-inverse-foreground sm:gap-xl sm:px-xl"
    >
      <div className="flex min-w-fit flex-1 items-center gap-l md:min-w-0">
        {browser ? (
          <Link
            href={side.pickerUrl}
            onClick={side.onChangeTrade}
            title={picker("change")}
            aria-label={picker("change")}
            className="flex h-9 shrink-0 items-center gap-xs hover:underline"
          >
            <span className="max-[359px]:sr-only">{t("short")}</span>
            <ChevronsUpDown className="size-4" aria-hidden />
          </Link>
        ) : (
          <span className="shrink-0 font-medium">{t("short")}</span>
        )}
        <span className="hidden truncate text-inverse-foreground/75 md:inline" title={detail}>
          {detail}
        </span>
      </div>
      {browser ? (
        <button
          type="button"
          className="h-full shrink-0 cursor-pointer hover:underline"
          onClick={side.onSwitch}
        >
          {switchLabel}
        </button>
      ) : (
        <a
          href={"appUrl" in side ? `${side.appUrl}/demo/rental-side` : side.storefrontUrl}
          target={storefront ? undefined : "_blank"}
          rel={storefront ? undefined : "noopener noreferrer"}
          onClick={storefront ? undefined : () => trackDemoStep("storefront_opened")}
          className="inline-flex h-full shrink-0 items-center gap-xs hover:underline"
        >
          {switchLabel}
          {!storefront && <ArrowUpRight className="hidden size-3.5 sm:block" aria-hidden />}
        </a>
      )}
      <Button
        variant="inverse"
        size="xs"
        className="min-w-0 corner-full"
        render={
          <a
            href={signupUrl}
            onClick={browser ? side.onSignup : undefined}
            onAuxClick={(event) => {
              if (browser && event.button === 1) side.onSignup();
            }}
          />
        }
      >
        <span className="truncate sm:hidden">{t("signupShort")}</span>
        <span className="hidden sm:inline">{t("signup")}</span>
      </Button>
      {browser ? (
        <a href="/login" {...exitProps} onClick={side.onExit}>
          {exit}
        </a>
      ) : (
        <form method="post" action={"appUrl" in side ? `${side.appUrl}/demo/exit` : "/demo/exit"}>
          <button type="submit" {...exitProps}>
            {exit}
          </button>
        </form>
      )}
    </div>
  );
};
