"use client";

import type { ReactNode } from "react";

import {
  Armchair,
  Check,
  CreditCard,
  FacebookIcon,
  Globe,
  InstagramIcon,
  Mail,
  MapPin,
  MessageCircle,
  Plus,
  QrCode,
  X,
} from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";

import { ChatGptIcon, ClaudeIcon, LeChatIcon } from "@louez/ui/icons";
import { ProductGlassIcon } from "@louez/ui/icons/glass";
import { cn } from "@louez/utils";

import { GoogleIcon } from "@/components/shared/google-icon";
import { ReeentLogo } from "@/components/shared/reeent-logo";
import { ReeentSymbol } from "@/components/shared/reeent-symbol";
import { SocialNetworkIcon } from "@/components/shared/social-network-icon";
import { StripeMark } from "@/components/shared/stripe-mark";

import { useHomeOfferFeatured } from "./home-offer-tile";

/*
 * The vignettes of the home's offer cards (home-offer-tile.tsx): a few
 * miniature back-office pieces floating on the window's sky, each telling its
 * offer at a glance. Decorative only (`aria-hidden`): the card's title says
 * it. Sample names and figures are stand-ins, never the store's data.
 *
 * Each one is drawn on a 184 × 120 stage, centred in the window: the window
 * is 184px wide from `sm` and as tall as the card's words (120px at least),
 * a wider band on a phone. A featured tile's window is 336 × 160: a vignette
 * may then draw on the `wide` stage. Pieces may run past the stage on
 * purpose: the window crops them, the way a screenshot is cropped.
 */

/** A piece of miniature UI: the card's own white, a hairline and the white key's soft fall. */
const PIECE = "bg-card text-foreground shadow-key";

/** A miniature row: 28px high, its words at 10px. */
const ROW = cn(PIECE, "absolute flex h-7 items-center gap-s corner-m px-s text-body-xs");

const Stage = ({ wide = false, children }: { wide?: boolean; children: ReactNode }) => (
  <div
    aria-hidden
    className={cn(
      "pointer-events-none absolute top-1/2 left-1/2 -translate-1/2 select-none",
      wide ? "h-40 w-84" : "h-30 w-46",
    )}
  >
    {children}
  </div>
);

/* ---------------------------------------------------------------- Louez -- */

/** First product: a tiny product card and the ink "+ Ajouter" button, a second card behind. */
export const FirstProductVignette = () => {
  const t = useTranslations("common");
  const format = useFormatter();
  const price = (amount: number) =>
    format.number(amount, { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
  const card = (name: string, amount: number, className: string) => (
    <div className={cn(PIECE, "absolute flex w-24 flex-col gap-xs corner-l p-xs", className)}>
      {/* The photo's corner, concentric: 12 − 4px. */}
      <div className="bg-muted flex h-12 items-center justify-center corner-m">
        <ProductGlassIcon size={24} aria-hidden />
      </div>
      <div className="px-xxs pb-xxs text-body-xs">
        <p className="truncate font-medium">{name}</p>
        <p className="text-muted-foreground">
          {price(amount)} {t("perDay")}
        </p>
      </div>
    </div>
  );
  return (
    <Stage>
      {card("Vélo électrique", 35, "top-7 left-30")}
      {card("Kayak biplace", 25, "top-3 left-5")}
      <span className="bg-primary text-primary-foreground shadow-key absolute top-22.5 left-19 flex h-6 items-center gap-xxs corner-full px-s text-body-xs font-medium">
        <Plus className="size-3" strokeWidth={2.5} />
        {t("add")}
      </span>
    </Stage>
  );
};

/**
 * Test booking: reservation rows stacked, the front one marked as a test.
 * Three on the card's window; four, wider, on a featured card's.
 */
export const TestReservationVignette = () => {
  const t = useTranslations("common");
  const tTest = useTranslations("dashboard.testReservation");
  const wide = useHomeOfferFeatured();
  const rows = [
    { initials: "CL", name: "Camille L.", item: "Kayak", days: 2, status: "test" },
    { initials: "HM", name: "Hugo M.", item: "Paddle", days: 1, status: "confirmed" },
    { initials: "LP", name: "Léa P.", item: "Vélo", days: 3, status: "pending" },
    { initials: "NR", name: "Noé R.", item: "Canoë", days: 2, status: "confirmed" },
  ] as const;
  // Each row a step lower, narrower and further back, like a pile of cards,
  // its pile centred on the stage.
  const placement = wide
    ? [
        "top-4 left-8 w-68 z-4",
        "top-11.5 left-10 w-64 z-3",
        "top-19 left-12 w-60 z-2",
        "top-26.5 left-14 w-56 z-1",
      ]
    : ["top-3.5 left-4 w-40 z-3", "top-11 left-5.5 w-37 z-2", "top-18.5 left-7 w-34 z-1"];
  return (
    <Stage wide={wide}>
      {rows.slice(0, placement.length).map((row, index) => (
        <div
          key={row.name}
          className={cn(
            PIECE,
            "absolute flex h-10 items-center gap-s corner-l px-s",
            placement[index],
          )}
        >
          <span className="bg-muted text-foreground flex size-6 shrink-0 items-center justify-center corner-full text-body-xs font-medium">
            {row.initials}
          </span>
          <span className="min-w-0 flex-1 text-body-xs">
            <span className="block truncate font-medium">{row.name}</span>
            <span className="text-muted-foreground block truncate">
              {row.item} · {t("days", { count: row.days })}
            </span>
          </span>
          {row.status === "test" ? (
            <span className="bg-warning-transparent text-warning-ink corner-s px-xs text-body-xs font-medium">
              {tTest("badge")}
            </span>
          ) : (
            <span
              className={cn(
                "size-1.5 shrink-0 corner-full",
                row.status === "confirmed" ? "bg-success" : "bg-warning",
              )}
            />
          )}
        </div>
      ))}
    </Stage>
  );
};

/** "Se faire connaître": a row of channel keys, cropped at both edges of the window. */
export const VisibilityVignette = () => {
  const keys: ReactNode[] = [
    <Globe key="site" className="size-5" />,
    <Mail key="mail" className="size-5" />,
    <FacebookIcon key="facebook" className="size-5 text-[#1877f2]" />,
    <InstagramIcon key="instagram" className="size-5 text-[#e1306c]" />,
    <GoogleIcon key="google" className="size-5" />,
    <SocialNetworkIcon key="whatsapp" network="whatsapp" className="size-5 text-[#25d366]" />,
    <QrCode key="qr" className="size-5" />,
    <MapPin key="map" className="size-5" />,
    <MessageCircle key="sms" className="size-5" />,
  ];
  return (
    <Stage>
      {/* Nine keys (424px), centred: Google in the middle, a key cut on each side. */}
      <div className="absolute top-1/2 left-1/2 flex -translate-1/2 gap-m">
        {keys.map((icon, index) => (
          <span
            key={index}
            className={cn(PIECE, "flex size-10 shrink-0 items-center justify-center corner-l")}
          >
            {icon}
          </span>
        ))}
      </div>
    </Stage>
  );
};

/** One bar of the plan offer's chart: its amount above, its name below, 48px of bar between. */
const PlanOfferBar = ({
  amount,
  label,
  children,
}: {
  amount: string;
  label: string;
  children: ReactNode;
}) => (
  <span className="flex flex-col items-center gap-xs">
    <span className="text-body-xs font-medium tabular-nums">{amount}</span>
    <span className="flex h-12 w-8 flex-col justify-end">{children}</span>
    <span className="text-muted-foreground text-body-xs">{label}</span>
  </span>
);

/**
 * The plan offer, as a two-bar chart on a white piece: what the store paid
 * last month (stone) against the plan's price (ink), the gap between their
 * tops dashed in green — the saving the title states in words.
 */
export const PlanOfferVignette = ({
  planName,
  paid,
  planPrice,
  planShare,
}: {
  planName: string;
  /** What the store paid, rounded to the unit. */
  paid: string;
  /** The plan's price with VAT, rounded to the unit. */
  planPrice: string;
  /** The plan's price over what the store paid, 0 to 1: the ink bar's height. */
  planShare: number;
}) => {
  const t = useTranslations("dashboard.home.planOffer");
  // The bars stand 48px tall; the plan's never below a sliver, never above the paid one.
  const planHeight = Math.round(48 * Math.min(Math.max(planShare, 0.15), 1));
  return (
    <Stage>
      <div
        className={cn(
          PIECE,
          "absolute top-1/2 left-1/2 flex -translate-1/2 items-end gap-l corner-l px-l py-m",
        )}
      >
        <PlanOfferBar amount={paid} label={t("vignettePaid")}>
          <span className="bg-muted-foreground/40 h-full corner-t-xs" />
        </PlanOfferBar>
        <PlanOfferBar amount={planPrice} label={planName}>
          <span className="border-success min-h-0 flex-1 corner-t-xs border border-b-0 border-dashed" />
          <span className="bg-foreground shrink-0" style={{ height: planHeight }} />
        </PlanOfferBar>
      </div>
    </Stage>
  );
};

/* --------------------------------------------------------------- Agent -- */

/** The AI assistants: their marks on staggered rows, cropped on the right. */
export const AssistantVignette = () => {
  const rows = [
    { name: "Claude", Icon: ClaudeIcon, className: "top-3.5 left-4" },
    { name: "ChatGPT", Icon: ChatGptIcon, className: "top-11.5 left-8" },
    { name: "Mistral Vibe", Icon: LeChatIcon, className: "top-19.5 left-12" },
  ];
  return (
    <Stage>
      {rows.map(({ name, Icon, className }) => (
        <div key={name} className={cn(ROW, "w-48", className)}>
          <Icon className="size-3.5 shrink-0" />
          <span className="font-medium">{name}</span>
        </div>
      ))}
    </Stage>
  );
};

/* -------------------------------------------------------------- reeent -- */

/**
 * The launch seats: reeent's r on a white key (its icon, never on an orange
 * square), as large as an app icon, and the seats still open on a white
 * counter chip at its corner.
 */
export const ReeentSeatsVignette = ({ remaining }: { remaining: number }) => {
  const format = useFormatter();
  return (
    <Stage>
      <span
        className={cn(
          PIECE,
          "absolute top-1/2 left-1/2 flex size-16 -translate-1/2 items-center justify-center corner-xl",
        )}
      >
        <ReeentSymbol className="size-9" />
        <span
          className={cn(
            PIECE,
            "absolute -end-6 -bottom-3 flex h-6 items-center gap-xs corner-m px-s text-body-xs font-medium whitespace-nowrap tabular-nums",
          )}
        >
          <Armchair className="text-lueur-600 dark:text-lueur-400 size-3.5 shrink-0" />
          {format.number(remaining)}
        </span>
      </span>
    </Stage>
  );
};

/** Online payments: reeent's listing and the payments a store takes once Stripe is on. */
export const ReeentPaymentsVignette = () => {
  const tTypes = useTranslations("dashboard.reservations.payment.types");
  const format = useFormatter();
  const money = (amount: number) =>
    format.number(amount, { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
  return (
    <Stage>
      <div className={cn(ROW, "top-3.5 left-4 w-48")}>
        <ReeentLogo className="h-2.5 w-[43.9px] shrink-0" />
        <Check className="text-success-ink size-3 shrink-0" strokeWidth={3} />
      </div>
      <div className={cn(ROW, "top-11.5 left-8 w-48")}>
        <CreditCard className="text-muted-foreground size-3.5 shrink-0" />
        <span className="font-medium">{tTypes("rental")}</span>
        <span className="text-success-ink font-medium">+{money(45)}</span>
      </div>
      <div className={cn(ROW, "top-19.5 left-12 w-48")}>
        <CreditCard className="text-muted-foreground size-3.5 shrink-0" />
        <span className="font-medium">{tTypes("deposit")}</span>
        <span className="text-muted-foreground">{money(300)}</span>
      </div>
    </Stage>
  );
};

/**
 * reeent while Stripe checks the identity: reeent's white key (its r) × Stripe's
 * white key, 48px each, 12px apart from the × between them, and under them a
 * white chip whose blurple dot, Stripe's colour, pulses while the check runs
 * (still when motion is reduced). The row is centred, 22px from each side of
 * the stage.
 */
export const ReeentWaitingVignette = () => {
  const t = useTranslations("dashboard.home.reeentBanner.verifying");
  return (
    <Stage>
      <span
        className={cn(
          PIECE,
          "absolute top-4.5 left-5.5 flex size-12 items-center justify-center corner-l",
        )}
      >
        <ReeentSymbol className="size-7" />
      </span>
      <span
        className={cn(
          PIECE,
          "absolute top-8 left-20.5 flex size-5 items-center justify-center corner-full",
        )}
      >
        <X className="text-muted-foreground size-3" strokeWidth={2.5} />
      </span>
      <span
        className={cn(
          PIECE,
          "absolute top-4.5 left-28.5 flex size-12 items-center justify-center corner-l",
        )}
      >
        <StripeMark className="size-6" />
      </span>
      {/* As wide as the keys' row (140px) and centred under it; a longer
          translation grows it from Stripe's edge leftwards. */}
      <div className={cn(ROW, "top-18 right-5.5 w-max min-w-35 justify-center whitespace-nowrap")}>
        <span className="relative flex size-1.5 shrink-0">
          <span className="absolute inset-0 corner-full bg-[#635BFF] opacity-60 motion-safe:animate-ping" />
          <span className="relative size-1.5 corner-full bg-[#635BFF]" />
        </span>
        <span className="font-medium">{t("chip")}</span>
      </div>
    </Stage>
  );
};

/* --------------------------------------------------------------- Stripe -- */

/**
 * A Stripe account of the store's own: Stripe's white key, and beside it the
 * payments landing straight in the store's account.
 */
export const StripeAccountVignette = () => {
  const tTypes = useTranslations("dashboard.reservations.payment.types");
  const format = useFormatter();
  const money = (amount: number) =>
    format.number(amount, { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
  return (
    <Stage>
      <span
        className={cn(
          PIECE,
          "absolute top-4 left-4 flex size-12 items-center justify-center corner-l",
        )}
      >
        <StripeMark className="size-6" />
      </span>
      <div className={cn(ROW, "top-7.5 left-19 w-44")}>
        <CreditCard className="text-muted-foreground size-3.5 shrink-0" />
        <span className="font-medium">{tTypes("rental")}</span>
        <span className="text-success-ink font-medium">+{money(45)}</span>
        <Check className="text-success-ink size-3 shrink-0" strokeWidth={3} />
      </div>
      <div className={cn(ROW, "top-18.5 left-10 w-44")}>
        <CreditCard className="text-muted-foreground size-3.5 shrink-0" />
        <span className="font-medium">{tTypes("deposit")}</span>
        <span className="text-muted-foreground">{money(300)}</span>
      </div>
    </Stage>
  );
};
