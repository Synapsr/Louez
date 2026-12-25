"use client";

import { Fragment, type ReactNode, useEffect, useState } from "react";

import { ArrowDownLeft, ArrowRight, Check, ChevronDown, Minus } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";

import { isDepositHeld } from "@louez/payments/collector";
import { Badge, Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@louez/ui";
import { cn } from "@louez/utils";

import { Ciel } from "@/components/shared/ciel";
import { useMediaQuery } from "@/hooks/use-media-query";
import type { Ciel as CielName } from "@/lib/matieres/ciels";

import { useOnboardingPreview } from "../_lib/preview-context";
import { PanelSectionTitle } from "./panel-section-title";
import { PanelSteps } from "./panel-steps";
import { ReeentPaymentPanel } from "./reeent-payment-panel";

/** Sample amounts of the illustrated booking, in the store's currency. */
const SAMPLE_PAID = 145;
const SAMPLE_DEPOSIT = 300;

/**
 * The mode's picture: a booking as the owner will see it, a white card on the
 * sky of its status (DA: confirmed is Jade, pending is Ambre). Decorative: the
 * words under it carry the content.
 */
const PanelVisual = ({ ciel, children }: { ciel: CielName; children: ReactNode }) => (
  <Ciel animated name={ciel} className="flex h-64 items-center justify-center corner-xl px-xl">
    <div
      aria-hidden
      className="bg-card text-foreground shadow-overlay w-full max-w-84 space-y-l corner-l p-l"
    >
      {children}
    </div>
  </Ciel>
);

/** The sample customer's line, shared by both pictures. */
const MockCustomer = ({ badge }: { badge: ReactNode }) => {
  const t = useTranslations("onboarding.stripe.panel.payment");
  return (
    <div className="flex items-center gap-m">
      <span className="bg-muted grid size-9 shrink-0 place-items-center corner-full text-body-s font-heavy">
        {t("mockCustomer").charAt(0)}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-body-s font-heavy">{t("mockCustomer")}</p>
        <p className="text-muted-foreground truncate text-body-s">{t("mockItem")}</p>
      </div>
      {badge}
    </div>
  );
};

/** How long each beat of a looping demo holds, and the pause on its last one. */
const BEAT_MS = 1800;
const REST_MS = 2600;

/**
 * The beat a looping demo is on, 0 to `count - 1`, then again from 0. Under
 * reduced motion it holds the last beat: the whole story, still.
 */
const useLoopStage = (count: number) => {
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const [stage, setStage] = useState(0);
  useEffect(() => {
    if (reducedMotion) return;
    const timer = setTimeout(
      () => setStage((current) => (current + 1) % count),
      stage === count - 1 ? REST_MS : BEAT_MS,
    );
    return () => clearTimeout(timer);
  }, [count, reducedMotion, stage]);
  return reducedMotion ? count - 1 : stage;
};

/** A line of a demo that shows up on its beat: kept in place before, so nothing jumps. */
const Beat = ({
  shown,
  className,
  children,
}: {
  shown: boolean;
  className?: string;
  children: ReactNode;
}) => (
  <div
    className={cn(
      "ease-lagon transition-[opacity,translate] duration-500 motion-reduce:transition-none",
      shown ? "translate-y-0 opacity-100" : "translate-y-1 opacity-0",
      className,
    )}
  >
    {children}
  </div>
);

/** The tick a demo line or a step earns, popping in when it lands. */
const DoneTick = ({ className }: { className?: string }) => (
  <Check
    strokeWidth={2.5}
    className={cn(
      "text-success animate-in zoom-in-50 fade-in size-4 shrink-0 duration-300",
      className,
    )}
  />
);

/**
 * The service's lock, closing: its shackle drops into the body and holds, then opens
 * again a little later, on a slow loop (still under reduced motion). The view
 * box keeps room above the shackle for its lift.
 */
const ClosingLock = () => (
  <svg aria-hidden viewBox="-1 -2 18 18" className="size-4.5" fill="none">
    <path
      d="M5 7V5a3 3 0 0 1 6 0v2"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      className="motion-safe:animate-[lock-close_3.2s_ease-in-out_infinite]"
    />
    <rect x="3" y="7" width="10" height="7" rx="2" fill="currentColor" />
  </svg>
);

function PaymentPanel() {
  const t = useTranslations("onboarding.stripe.panel.payment");
  const format = useFormatter();
  const { preview } = useOnboardingPreview();
  const { paymentService } = preview;
  // Louez's own Stripe, or another service the store joins with its key.
  const other = paymentService?.processor ? paymentService : null;
  const name = paymentService?.name ?? "";
  const depositStaysOnCard = !paymentService || isDepositHeld(paymentService.deposit);
  const setup = other
    ? [
        { key: "account", lead: t("keyAccount"), label: t("keyAccountDetail", { name }) },
        { key: "key", lead: t("keyPaste"), label: t("keyPasteDetail") },
      ]
    : [
        { key: "account", lead: t("setupAccountTime"), label: t("setupAccount") },
        { key: "identity", lead: t("setupIdentityTime"), label: t("setupIdentity") },
      ];
  // Paid at booking, then the deposit held, then the payout.
  const stage = useLoopStage(3);
  const money = (amount: number) =>
    format.number(amount, {
      style: "currency",
      currency: preview.currency,
      maximumFractionDigits: 0,
    });

  return (
    <div
      key="payment"
      className="animate-in fade-in slide-in-from-bottom-2 space-y-xxl duration-500"
    >
      {/* What it gives first, then the demo of it. */}
      <div className="space-y-m">
        <h2 className="text-body-xl font-heavy text-balance">{t("headline")}</h2>
        <p className="text-muted-foreground text-body-m text-pretty">
          {!other
            ? t("valueBody")
            : t(depositStaysOnCard ? "valueBodyHeld" : "valueBodyPaid", { name })}
        </p>
      </div>

      <PanelVisual ciel="jade">
        <MockCustomer badge={<Badge variant="success">{t("mockPaid")}</Badge>} />
        {/* A vertical list of amounts, label left, amount right. */}
        <dl className="edge-t-s space-y-s pt-l text-body-s">
          <Beat shown className="flex items-center justify-between gap-l">
            <dt>{t("mockOnline")}</dt>
            <dd className="font-heavy tabular-nums">{money(SAMPLE_PAID)}</dd>
          </Beat>
          <Beat
            shown={stage >= 1}
            className="text-muted-foreground flex items-center justify-between gap-l"
          >
            <dt>{t(depositStaysOnCard ? "mockDeposit" : "mockDepositPaid")}</dt>
            <dd className="tabular-nums">{money(SAMPLE_DEPOSIT)}</dd>
          </Beat>
        </dl>
        <Beat
          shown={stage >= 2}
          className="bg-muted flex items-center gap-m corner-m px-m py-s text-body-s"
        >
          <ArrowDownLeft className="text-success size-4 shrink-0" />
          <span className="min-w-0 flex-1 truncate">
            {other ? t("mockPayoutService", { name }) : t("mockPayout")}
          </span>
          {stage >= 2 && <DoneTick />}
        </Beat>
      </PanelVisual>

      {/* The service's reassurance: who holds the money, then what it takes. */}
      <section className="bg-muted space-y-l corner-xl p-l">
        <div className="flex items-start gap-l">
          <span className="bg-card shadow-card text-foreground grid size-9 shrink-0 place-items-center corner-m">
            <ClosingLock />
          </span>
          <div className="min-w-0 space-y-xxs">
            <p className="text-body-m font-heavy">{t("serviceTitle", { name })}</p>
            <p className="text-muted-foreground text-body-s text-pretty">
              {other ? t("serviceBody", { name }) : t("stripeBody")}
            </p>
          </div>
        </div>
        {/* Three steps in a row, joined by arrows. */}
        <ol className="flex items-stretch gap-xs">
          {setup.map((step) => (
            <Fragment key={step.key}>
              <li className="bg-card shadow-card flex min-w-0 flex-1 flex-col gap-xxs corner-m p-m">
                <span className="text-body-m font-heavy text-balance tabular-nums">
                  {step.lead}
                </span>
                <span className="text-muted-foreground text-body-s text-balance">{step.label}</span>
              </li>
              <ArrowRight
                aria-hidden
                className="text-muted-foreground size-4 shrink-0 self-center"
              />
            </Fragment>
          ))}
          {/* The goal of the row: a large tick, the step's word in ink. */}
          <li className="bg-card shadow-card flex min-w-0 flex-1 flex-col items-center justify-center gap-xs corner-m p-m text-center">
            <span className="bg-success text-success-foreground grid size-8 place-items-center corner-full">
              <Check strokeWidth={3} className="size-4.5" />
            </span>
            <span className="text-body-s font-heavy text-balance">{t("setupLive")}</span>
          </li>
        </ol>
      </section>

      <p className="text-muted-foreground text-body-m">{t("laterShort")}</p>
    </div>
  );
}

function RequestPanel() {
  const t = useTranslations("onboarding.stripe.panel.request");
  const format = useFormatter();
  const { preview } = useOnboardingPreview();
  // The request arrives, the owner accepts it, the payment is collected at pickup.
  const stage = useLoopStage(3);

  // Five events folded into three steps: each one pairs what happens with
  // what follows from it. Each is ticked as the demo above plays it.
  const steps = [
    { key: "send", title: t("step1"), detail: t("step2") },
    { key: "decide", title: t("step3"), detail: t("step4") },
    { key: "collect", title: t("step5"), detail: t("pros3") },
  ];

  const fakeButton =
    "flex h-8 flex-1 items-center justify-center corner-full text-body-s font-medium";
  const collected = format.number(SAMPLE_PAID, {
    style: "currency",
    currency: preview.currency,
    maximumFractionDigits: 0,
  });

  return (
    <div
      key="request"
      className="animate-in fade-in slide-in-from-bottom-2 space-y-xxl duration-500"
    >
      <h2 className="text-body-xl font-heavy text-balance">{t("headline")}</h2>

      <PanelVisual ciel="ambre">
        <p className="text-muted-foreground text-body-s font-heavy">{t("mockTitle")}</p>
        <MockCustomer
          badge={
            stage === 0 ? (
              <Badge variant="pending">{t("mockStatus")}</Badge>
            ) : (
              <Badge variant="success" className="animate-in fade-in zoom-in-95 duration-300">
                {t("mockConfirmed")}
              </Badge>
            )
          }
        />
        {/* One line under the customer, the same height on every beat. */}
        {stage === 0 ? (
          <div className="flex gap-s">
            <span className={cn(fakeButton, "shadow-hairline bg-card")}>{t("mockDecline")}</span>
            <span className={cn(fakeButton, "bg-primary text-primary-foreground animate-pulse")}>
              {t("mockAccept")}
            </span>
          </div>
        ) : (
          <p
            key={stage}
            className="bg-muted animate-in fade-in slide-in-from-bottom-1 flex h-8 items-center gap-m corner-m px-m text-body-s duration-300"
          >
            <span className="min-w-0 flex-1 truncate">
              {stage === 1 ? t("mockConfirmationSent") : t("mockCollected")}
            </span>
            {stage === 2 && <span className="font-heavy tabular-nums">{collected}</span>}
            <DoneTick />
          </p>
        )}
      </PanelVisual>

      <section className="space-y-l">
        <PanelSectionTitle>{t("howTitle")}</PanelSectionTitle>
        <PanelSteps steps={steps} doneThrough={stage} />
      </section>

      {/* The trade-offs stay a click away: the panel keeps to the demo and its steps. */}
      <Collapsible>
        <CollapsibleTrigger className="group flex items-center gap-xs corner-s text-body-m font-heavy transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
          {t("goodToKnow")}
          <ChevronDown
            aria-hidden
            className="text-muted-foreground size-4 transition-transform group-data-panel-open:rotate-180"
          />
        </CollapsibleTrigger>
        <CollapsiblePanel>
          <ul className="space-y-m pt-l text-body-m">
            {(["pros1", "pros2"] as const).map((key) => (
              <li key={key} className="flex items-center gap-l">
                <Check className="size-4 shrink-0 text-success" />
                {t(key)}
              </li>
            ))}
            {(["cons1", "cons2", "cons3"] as const).map((key) => (
              <li key={key} className="text-muted-foreground flex items-center gap-l">
                <Minus className="size-4 shrink-0 text-warning-ink" />
                {t(key)}
              </li>
            ))}
          </ul>
        </CollapsiblePanel>
      </Collapsible>

      {preview.paymentService && (
        <p className="text-muted-foreground text-body-m">{t("switchNote")}</p>
      )}
    </div>
  );
}

/**
 * Right-column companion of the reservation-mode step: instead of the
 * storefront preview, it shows the selected mode: what it gives, a booking
 * playing out in a loop (paid online, or requested then accepted, its steps
 * ticked as it goes), and the service's reassurance or the trade-offs. It follows
 * the radio selection live. It holds no action: the step's buttons sit under the choice.
 *
 * Loueurs coming from reeent have no mode to choose — reeent only publishes
 * stores that can charge online — so they get the explanation-only variant.
 */
export function PaymentModePanel({ fromReeent }: { fromReeent: boolean }) {
  const { preview } = useOnboardingPreview();

  if (fromReeent) return <ReeentPaymentPanel />;

  return preview.reservationMode === "payment" ? <PaymentPanel /> : <RequestPanel />;
}
