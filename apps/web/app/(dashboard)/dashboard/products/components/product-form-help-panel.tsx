"use client";

import { type ReactNode, useLayoutEffect, useRef, useState } from "react";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Box, Boxes, Check, ImageIcon, Infinity as InfinityIcon, Tag } from "lucide-react";
import { useTranslations } from "next-intl";

import { IconTile } from "@louez/ui/components/icon-tile";
import { cn, formatCurrency } from "@louez/utils";

import { useFormatLocale } from "@/hooks/use-format-locale";

import type { ProductFormComponentApi, ProductFormValues } from "../types";
import { getStockOption, type StockOption } from "../utils/util.product-kind-choices";
import { useDurationFormat } from "./use-duration-format";
import { usePricingDraft } from "./use-pricing-draft";

/** The part of a new product's form being filled, which the help speaks to. */
export type ProductFormHelpTopic = "product" | "price" | "stock";

/** The topics in the form's order: the card slides the way the pointer went. */
const TOPIC_ORDER: Record<ProductFormHelpTopic, number> = { product: 0, price: 1, stock: 2 };

const TOPIC_ICON = { product: ImageIcon, price: Tag, stock: Boxes } as const;

/** How many items the stock picture draws before it says "+N". */
const MAX_DRAWN_ITEMS = 6;

interface ProductFormHelpPanelProps {
  topic: ProductFormHelpTopic;
  form: ProductFormComponentApi;
  watchedValues: ProductFormValues;
  currency: string;
  /** The store has the AI advisor on: its context field is on the form. */
  showAiContext: boolean;
}

const toAmount = (raw: string | number | undefined | null) =>
  Number.parseFloat(String(raw ?? "").replace(",", "."));

/** One line of the price picture: a duration and what it costs. */
const PriceRow = ({
  label,
  amount,
  strong,
}: {
  label: string;
  amount: string;
  strong?: boolean;
}) => (
  <div className="flex items-baseline gap-s text-body-s">
    <span className="text-muted-foreground shrink-0">{label}</span>
    <span aria-hidden className="border-border mb-1 min-w-4 flex-1 border-b border-dotted" />
    <span className={cn("tabular-nums", strong ? "font-heavy" : "font-medium")}>{amount}</span>
  </div>
);

/** A small square standing for one item of stock. */
const Item = ({
  children,
  faded,
  out,
}: {
  children?: ReactNode;
  faded?: boolean;
  out?: boolean;
}) => (
  <span
    className={cn(
      "bg-card shadow-hairline text-muted-foreground grid size-7 place-items-center corner-s text-body-xs font-medium tabular-nums",
      faded && "opacity-40",
      out && "bg-foreground text-background shadow-none",
    )}
  >
    {children}
  </span>
);

/**
 * What a new product's form no longer says under its fields, as a small card
 * in the right column for the part being filled (focus or pointer): a picture
 * that answers at a glance — what the customer pays for each duration, the
 * stock as items, the three things that make a good product page — and one or
 * two lines under it. From one part to the next the card fades and slides the
 * way the pointer went (down the form, the new card comes up from below), and
 * eases to its new height.
 */
export function ProductFormHelpPanel({
  topic,
  form,
  watchedValues,
  currency,
  showAiContext,
}: ProductFormHelpPanelProps) {
  const { intl: formatLocale } = useFormatLocale();
  const t = useTranslations("dashboard.products.form");
  const draft = usePricingDraft(form, watchedValues);
  const { long } = useDurationFormat();
  const reducedMotion = useReducedMotion() ?? false;
  const money = (value: number) => formatCurrency(value, currency, formatLocale);
  const pricingKind = watchedValues.pricingKind ?? "duration";

  // The way the pointer went since the last topic: 1 down the form, -1 up.
  const previous = useRef(topic);
  const direction = useRef(1);
  if (previous.current !== topic) {
    direction.current = TOPIC_ORDER[topic] > TOPIC_ORDER[previous.current] ? 1 : -1;
    previous.current = topic;
  }

  let picture: ReactNode = null;
  const lines: ReactNode[] = [];

  if (topic === "product") {
    picture = (
      <ul className="space-y-xs text-body-s">
        {[t("create.help.productName"), t("create.help.productDescription")].map((tip) => (
          <li key={tip} className="flex gap-s">
            <Check aria-hidden className="text-success-ink mt-0.5 size-3.5 shrink-0" />
            <span className="text-pretty">{tip}</span>
          </li>
        ))}
      </ul>
    );
    if (showAiContext) lines.push(t("aiContextHint"));
  }

  if (topic === "price") {
    const deposit = toAmount(watchedValues.deposit);
    if (pricingKind === "fixed") {
      const price = toAmount(watchedValues.price);
      picture =
        price > 0 ? (
          <div>
            <p className="text-body-xl font-heavy tabular-nums">{money(price)}</p>
            <p className="text-muted-foreground text-body-s">{t("create.help.perRental")}</p>
          </div>
        ) : null;
      if (!(price > 0)) lines.push(t("pricingKindFixedDescription"));
    } else if (draft.hasBaseRate) {
      const tiers = [...draft.tiers]
        .filter((tier) => toAmount(tier.price) > 0 && tier.duration > 0)
        .slice(0, 3);
      picture = (
        <div className="space-y-xs">
          <PriceRow
            label={long(draft.baseRate.duration, draft.baseRate.unit)}
            amount={money(toAmount(draft.baseRate.price))}
            strong
          />
          {tiers.map((tier, index) => (
            <PriceRow
              key={tier.id ?? index}
              label={long(tier.duration, tier.unit)}
              amount={money(toAmount(tier.price))}
            />
          ))}
        </div>
      );
      if (draft.validRates.length > 0) {
        lines.push(
          t(`calculationMode.${draft.isProrated ? "prorated" : "whole"}.tiersDescription`),
        );
      }
    } else {
      lines.push(t("pricingKindDurationDescription"));
    }
    lines.push(
      deposit > 0
        ? t("create.help.depositAmount", { amount: money(deposit) })
        : `${t("deposit")} · ${t("create.depositHint")}`,
    );
  }

  if (topic === "stock") {
    const option: StockOption = getStockOption(watchedValues);
    const quantity = Math.max(1, Math.floor(Number(watchedValues.quantity) || 1));
    const drawn = Math.min(quantity, MAX_DRAWN_ITEMS);
    picture = (
      <div className="flex flex-wrap items-center gap-xs">
        {option === "untracked" ? (
          <Item>
            <InfinityIcon className="size-4" />
          </Item>
        ) : option === "units" ? (
          [1, 2, 3].map((n) => <Item key={n}>{n}</Item>)
        ) : (
          <>
            {Array.from({ length: drawn }, (_, index) => (
              // A consumable leaves: the last one drawn is on its way out.
              <Item key={index} faded={option === "consumable" && index >= drawn - 1 && drawn > 1}>
                <Box className="size-3.5" />
              </Item>
            ))}
            {quantity > drawn && (
              <span className="text-muted-foreground text-body-s tabular-nums">
                +{quantity - drawn}
              </span>
            )}
            <span className="ms-xs text-body-s font-medium">
              {t("create.help.itemsCount", { count: quantity })}
            </span>
          </>
        )}
      </div>
    );
    const meaning: Record<StockOption, string> = {
      quantity: t("unitTracking.modeQuantityDescription"),
      units: t("unitTracking.modeUnitsDescription"),
      consumable: t("stockKindConsumableDescription"),
      untracked: t("stockKindUntrackedDescription"),
    };
    lines.push(meaning[option]);
    if (option === "consumable") lines.push(t("stockKindConsumableSwitchesPricing"));
  }

  // The content's height, measured, for the card to ease to.
  const contentRef = useRef<HTMLDivElement>(null);
  const [contentHeight, setContentHeight] = useState<number | "auto">("auto");
  useLayoutEffect(() => {
    const node = contentRef.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setContentHeight(entry.contentRect.height);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const Icon = TOPIC_ICON[topic];
  const offset = reducedMotion ? 0 : 8;

  return (
    <section aria-live="polite" className="bg-card shadow-card overflow-hidden corner-xl p-l">
      {/* The card follows its content's height, eased, rather than jumping. */}
      <motion.div
        initial={false}
        animate={{ height: contentHeight }}
        transition={{ duration: reducedMotion ? 0 : 0.2, ease: [0.215, 0.61, 0.355, 1] }}
      >
        <div ref={contentRef}>
          <AnimatePresence initial={false} mode="wait" custom={direction.current}>
            <motion.div
              key={topic}
              custom={direction.current}
              variants={{
                enter: (dir: number) => ({ opacity: 0, y: offset * dir }),
                center: { opacity: 1, y: 0 },
                exit: (dir: number) => ({ opacity: 0, y: -offset * dir }),
              }}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: reducedMotion ? 0 : 0.12, ease: [0.215, 0.61, 0.355, 1] }}
              className="space-y-l"
            >
              <div className="flex items-center gap-m">
                <IconTile size="sm" variant="soft" tone="neutral">
                  <Icon />
                </IconTile>
                <div className="min-w-0">
                  <p className="text-muted-foreground text-body-xs font-medium">
                    {t("create.help.title")}
                  </p>
                  <p className="text-body-m font-heavy">{t(`create.help.topic.${topic}`)}</p>
                </div>
              </div>
              {picture}
              {lines.length > 0 && (
                <ul className="text-muted-foreground space-y-xs text-body-s text-pretty">
                  {lines.map((line, index) => (
                    <li key={index}>{line}</li>
                  ))}
                </ul>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </motion.div>
    </section>
  );
}
