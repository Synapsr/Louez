import Link from "next/link";

import { getFormatter, getTranslations } from "next-intl/server";

import { Button } from "@louez/ui";
import { cn } from "@louez/utils";

import styles from "./stripe-connected.module.css";

const Check = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" aria-hidden>
    <path d="m5 12.5 4.5 4.5L19 7.5" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/**
 * Back from Stripe's onboarding, flat on the page (no frame around it): the Jade
 * Ciel (a still, globals.css `sky-ciel-*`) where, once the account takes payments,
 * a payment, a deposit and a payout arrive one after the other (stripe-connected.module.css);
 * the Ambre one with a glass « ! » when Stripe still needs something. Then the
 * title, what it means and the way on.
 */
export const StripeConnectedCard = async ({
  active,
  currency,
}: {
  active: boolean;
  /** The store's currency: the scene's amounts are written in it. */
  currency: string;
}) => {
  const t = await getTranslations("dashboard.settings.payments.callback");
  const format = await getFormatter();
  const money = (amount: number) => format.number(amount, { style: "currency", currency });
  const facts = [t("factPayments"), t("factPayouts"), t("factFollow")];
  const notifications = [
    { label: t("scenePayment"), amount: `+${money(45)}` },
    { label: t("sceneDeposit"), amount: money(300) },
    { label: t("scenePayout"), amount: money(182.4) },
  ];

  return (
    <div className="w-full max-w-lg space-y-xl">
      <div
        className={cn(
          "sky relative grid h-52 place-items-center overflow-hidden corner-xl max-sm:h-44",
          active ? "sky-ciel-jade" : "sky-ciel-ambre",
        )}
      >
        {active ? (
          <ul aria-hidden className={styles.scene}>
            {notifications.map(({ label, amount }) => (
              <li
                key={label}
                className={cn(
                  styles.pill,
                  "flex items-center gap-m corner-full bg-white/92 py-s ps-s pe-l text-body-s text-neutral-900 shadow-raised backdrop-blur-md",
                )}
              >
                <span className="grid size-6 shrink-0 place-items-center corner-full bg-emerald-600 text-white">
                  <Check className="size-3.5" />
                </span>
                <span className="min-w-0 flex-1 truncate font-medium">{label}</span>
                <span className="font-heavy tabular-nums">{amount}</span>
              </li>
            ))}
          </ul>
        ) : (
          <span
            aria-hidden
            className="grid size-20 place-items-center corner-xl bg-white/16 text-display-xs font-heavy text-white shadow-key ring-1 ring-white/32 ring-inset backdrop-blur-md"
          >
            !
          </span>
        )}
      </div>

      <div className="space-y-s">
        <h1 className="text-display-xs font-heavy tracking-tight">
          {active ? t("successTitle") : t("incompleteTitle")}
        </h1>
        <p className="text-muted-foreground text-body-m text-pretty">
          {active ? t("successDescription") : t("incompleteDescription")}
        </p>
      </div>

      {active && (
        <ul className="space-y-m">
          {facts.map((fact) => (
            <li key={fact} className="flex items-start gap-m text-body-m">
              <span
                aria-hidden
                className="bg-success/12 text-success-ink mt-[2px] grid size-5 shrink-0 place-items-center corner-full"
              >
                <Check className="size-3" />
              </span>
              {fact}
            </li>
          ))}
        </ul>
      )}

      <Button size="lg" className="w-full" render={<Link href="/dashboard/settings/payments" />}>
        {active ? t("seePayments") : t("backToSettings")}
      </Button>
    </div>
  );
};
