"use client";

import { useId } from "react";

import { Nfc } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { cn } from "@louez/utils";

import type { ConnectedAccountFinances } from "@/lib/stripe/connected-account-finances";

import { formatStripeAmount } from "./format-stripe-amount";

type Balance = ConnectedAccountFinances["balances"][number];

interface StripeBalanceCardProps {
  /**
   * The balance to print on the card, one line per currency, the store's own
   * first. Left out (no account yet, a shared account, Stripe unreachable):
   * the card shows a blank number instead.
   */
  balances?: readonly Balance[] | null;
  /**
   * "brand": the black card with Stripe's blurple, for the store's account.
   * "muted": a grey card, for an account that cannot be shown or used (shared,
   * unreachable, a former account, Stripe not set up).
   */
  tone?: "brand" | "muted";
  className?: string;
}

/**
 * The Stripe balance drawn as a payment card: what the store has collected
 * reads at a glance, the way a card does. Black, lit by Stripe's blurple from
 * one corner, with a sweep of light on hover; grey when the account is out of
 * reach. Without figures it stays a blank card, the picture of what connecting
 * brings.
 */
export const StripeBalanceCard = ({
  balances,
  tone = "brand",
  className,
}: StripeBalanceCardProps) => {
  const locale = useLocale();
  const t = useTranslations("dashboard.settings.payments.finances");
  // A plain id: React's own may hold characters an SVG `url(#…)` reference trips on.
  const chipGradientId = `stripe-chip-${useId().replace(/[^a-zA-Z0-9-]/g, "")}`;
  const [main, ...others] = balances ?? [];
  const muted = tone === "muted";

  const pendingLine = [main, ...others]
    .filter(Boolean)
    .map((balance) => formatStripeAmount(balance.pendingAmount, balance.currency, locale))
    .join(" · ");

  return (
    <div
      className={cn(
        // A real card's proportions and corners (about 3.7% of its width).
        "group/card relative isolate flex aspect-[1.586] w-full max-w-80 flex-col justify-between overflow-hidden corner-l p-xl",
        muted
          ? "bg-muted text-muted-foreground shadow-[inset_0_0_0_1px_var(--border)]"
          : [
              "text-white",
              // Black, Stripe's blurple coming in from the top corner: the
              // card is theirs, in light and dark alike.
              "bg-[#0e0e13] bg-[image:radial-gradient(110%_85%_at_100%_0%,rgb(99_91_255/0.55)_0%,rgb(99_91_255/0.12)_45%,transparent_70%),linear-gradient(160deg,#1b1b23_0%,#0b0b0f_100%)]",
              // A hairline edge, and a shadow that falls straight down: it
              // never spills past the card's sides (the settings column clips).
              "shadow-[inset_0_0_0_1px_rgb(255_255_255/0.08),0_12px_24px_-12px_rgb(0_0_0/0.5)]",
            ],
        className,
      )}
    >
      {/* On hover, a band of light sweeps once across the card, the way a
          real one catches it. The brand card only, and not with reduced motion. */}
      {!muted && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 -z-10 bg-[image:linear-gradient(115deg,transparent_35%,rgb(255_255_255/0.14)_48%,rgb(255_255_255/0.04)_55%,transparent_65%)] bg-size-[250%_100%] bg-position-[110%_0] bg-no-repeat transition-[background-position] duration-700 ease-out group-hover/card:bg-position-[-10%_0] motion-reduce:hidden"
        />
      )}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-m">
          <svg aria-hidden viewBox="0 0 30 22" className={cn("h-5.5 w-7.5", muted && "grayscale")}>
            <defs>
              <linearGradient id={chipGradientId} x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#f3dc8c" />
                <stop offset="1" stopColor="#b8913a" />
              </linearGradient>
            </defs>
            <rect width="30" height="22" rx="4.5" fill={`url(#${chipGradientId})`} />
            <path
              d="M0 8h9m12 0h9M0 14h9m12 0h9M9 0v22m12-22v22M9 11h12"
              stroke="#7a5d18"
              strokeOpacity=".45"
              strokeWidth="1"
              fill="none"
            />
          </svg>
          <Nfc aria-hidden className="size-4.5 opacity-60" />
        </div>
        <span className="text-body-l font-heavy tracking-tight">Stripe</span>
      </div>

      {main ? (
        <div className="min-w-0 space-y-xxs">
          <p className="text-body-s font-medium tracking-[0.08em] uppercase opacity-70">
            {t("available")}
          </p>
          <p
            className={cn(
              "text-body-xxl font-heavy break-words tabular-nums",
              muted && "text-foreground",
            )}
          >
            {formatStripeAmount(main.availableAmount, main.currency, locale)}
          </p>
          {others.map((balance) => (
            <p key={balance.currency} className="text-body-m font-medium tabular-nums opacity-80">
              {formatStripeAmount(balance.availableAmount, balance.currency, locale)}
            </p>
          ))}
        </div>
      ) : (
        <p aria-hidden className="text-body-l font-medium tracking-[0.2em] opacity-50">
          •••• •••• •••• ••••
        </p>
      )}

      {main ? (
        <div className="flex items-center justify-between gap-m text-body-s font-medium">
          <span className="opacity-70">{t("pending")}</span>
          <span className="tabular-nums opacity-90">{pendingLine}</span>
        </div>
      ) : (
        <span aria-hidden className="h-4" />
      )}
    </div>
  );
};
