"use client";

import { Lock } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";

import { cn } from "@louez/utils";

import { usePublicEnv } from "@/components/shared/public-env-provider";

import { useOnboardingPreview } from "../_lib/preview-context";
import { readableTextColor } from "../_lib/util.preview-color";
import { StorefrontPreviewProduct } from "./storefront-preview-product";

const SAMPLE_PRICES = [18, 32, 45] as const;
const PLACEHOLDER_SHAPES = ["hills", "peak", "dunes"] as const;

export function StorefrontPreview() {
  const t = useTranslations("onboarding.preview");
  const tStore = useTranslations("onboarding.store");
  const { preview } = useOnboardingPreview();
  const { NEXT_PUBLIC_APP_DOMAIN: appDomain } = usePublicEnv();

  const isDark = preview.theme === "dark";
  const name = preview.storeName.trim();
  const slug = preview.slug.trim() || tStore("slugDefault");
  const initial = (name || "L").charAt(0).toUpperCase();
  const ctaLabel = preview.reservationMode === "payment" ? t("pay") : t("reserve");
  const format = useFormatter();
  // Sample prices: they only show the store's currency, never real products.
  const formatPrice = (amount: number) =>
    format.number(amount, {
      style: "currency",
      currency: preview.currency,
      maximumFractionDigits: 0,
    });

  const bar = isDark ? "bg-zinc-800" : "bg-zinc-200";

  return (
    // An illustration of the storefront-to-be (sample prices, fake buttons):
    // screen readers skip it, the form beside it carries the real content.
    <div aria-hidden className="bg-card shadow-overlay overflow-hidden corner-xl">
      {/* Browser chrome: a slim bar on the page's own ground, so the storefront
          leads. Follows the theme picked during onboarding. */}
      <div
        className={cn(
          // The address follows the dots: the preview bleeds off the right edge,
          // so a centred field would sit half out of view.
          "flex items-center gap-l",
          "edge-b-s px-l py-m",
          "transition-colors duration-500",
          isDark ? "border-zinc-900 bg-zinc-950" : "border-zinc-100 bg-white",
        )}
      >
        <div className="flex gap-xs">
          <span className="size-2 corner-full bg-[#ff5f57]" />
          <span className="size-2 corner-full bg-[#febc2e]" />
          <span className="size-2 corner-full bg-[#28c840]" />
        </div>

        <div
          className={cn(
            "flex h-5 min-w-0 items-center gap-xs",
            "corner-full px-m",
            "text-body-xxs",
            "transition-colors duration-500",
            isDark ? "bg-zinc-900 text-zinc-500" : "bg-zinc-100 text-zinc-500",
          )}
        >
          <Lock className="size-2 shrink-0 opacity-60" />
          <span className="truncate">
            {slug}.{appDomain}
          </span>
        </div>
        {/* <div className="ml-auto flex items-center gap-2">
          {preview.userName && (
            <span className="text-muted-foreground max-w-32 truncate text-[11px]">
              {preview.userName}
            </span>
          )}
          {preview.userImage ? (
            <img
              src={preview.userImage}
              alt=""
              className="size-6 shrink-0 rounded-full border object-cover"
            />
          ) : (
            <div className="relative size-6 shrink-0 overflow-hidden rounded-full border">
              <GradientAvatar seed={preview.userSeed} size={24} />
              {preview.userName && (
                <span className="absolute inset-0 flex items-center justify-center text-[10px] font-semibold text-white drop-shadow-sm">
                  {preview.userName.charAt(0).toUpperCase()}
                </span>
              )}
            </div>
          )}
        </div> */}
      </div>

      {/* Storefront viewport — follows the theme picked during onboarding */}
      <div className={cn("transition-colors duration-500", isDark ? "bg-zinc-950" : "bg-white")}>
        {/* Storefront header */}
        <div
          className={cn(
            "flex items-center justify-between",
            "edge-b-s px-xxl py-xl",
            "transition-colors duration-500",
            isDark ? "border-zinc-800" : "border-zinc-200",
          )}
        >
          <div className="flex min-w-0 items-center gap-l">
            {preview.logoUrl ? (
              <img src={preview.logoUrl} alt="" className="size-7 shrink-0  object-contain" />
            ) : (
              <div
                className={cn(
                  "flex size-7 shrink-0 items-center justify-center",
                  "corner-s",
                  "text-body-s font-heavy",
                  "transition-colors duration-500",
                )}
                style={{
                  backgroundColor: preview.primaryColor,
                  color: readableTextColor(preview.primaryColor),
                }}
              >
                {initial}
              </div>
            )}
            {name ? (
              <span
                className={cn(
                  "truncate text-body-m font-heavy transition-colors duration-500",
                  isDark ? "text-zinc-100" : "text-zinc-900",
                )}
              >
                {name}
              </span>
            ) : (
              <span className={cn("h-3 w-24 corner-full transition-colors duration-500", bar)} />
            )}
          </div>
          <div className="flex items-center gap-xl">
            <span className={cn("h-2 w-10 corner-full transition-colors duration-500", bar)} />
            <span className={cn("h-2 w-8 corner-full transition-colors duration-500", bar)} />
            <span
              className="h-7 w-16 corner-m transition-colors duration-500"
              style={{ backgroundColor: preview.primaryColor }}
            />
          </div>
        </div>

        {/* Hero */}
        <div className="space-y-l px-xxl pt-[calc(var(--space-xxl)*4/3)] pb-xxl">
          <div className={cn("h-4 w-2/5 corner-full transition-colors duration-500", bar)} />
          <div
            className={cn(
              "h-2.5 w-3/5 corner-full transition-colors duration-500",
              isDark ? "bg-zinc-900" : "bg-zinc-100",
            )}
          />
        </div>

        {/* Product grid */}
        <div className="grid grid-cols-3 gap-xl px-xxl pb-[calc(var(--space-xxl)*4/3)]">
          {SAMPLE_PRICES.map((amount, index) => (
            <StorefrontPreviewProduct
              key={amount}
              isDark={isDark}
              primaryColor={preview.primaryColor}
              ctaLabel={ctaLabel}
              price={formatPrice(amount)}
              shape={PLACEHOLDER_SHAPES[index]}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
