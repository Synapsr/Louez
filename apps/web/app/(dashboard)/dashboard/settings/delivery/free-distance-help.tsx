"use client";

import { useTranslations } from "next-intl";

import type { DistanceUnit } from "@louez/types";
import { PopoverDescription } from "@louez/ui";
import { formatCurrency } from "@louez/utils";

import { HelpPopover } from "@/components/dashboard/help-popover";
import { useFormatDistance } from "@/hooks/use-format-distance";
import { useFormatLocale } from "@/hooks/use-format-locale";

/** The example of the help: round figures, in either unit and in a currency without decimals too. */
const EXAMPLE = { free: 10, trip: 30, pricePerUnit: 2 };

const NO_BREAK_SPACE = "\u00a0";

interface FreeDistanceHelpProps {
  currency: string;
  unit: DistanceUnit;
}

/** The "?" of the free distance: the rule in a sentence, then worked on one trip. */
export const FreeDistanceHelp = ({ currency, unit }: FreeDistanceHelpProps) => {
  const t = useTranslations("dashboard.settings.delivery");
  const { intl: formatLocale } = useFormatLocale();
  const { formatDistance } = useFormatDistance(unit);
  const charged = EXAMPLE.trip - EXAMPLE.free;
  const money = (amount: number) =>
    formatCurrency(amount, currency, formatLocale, { fractionDigits: 0 });
  const distance = (value: number) => formatDistance(value).replaceAll(" ", NO_BREAK_SPACE);

  // The calculation stays on one line: the text wraps before it, never inside.
  const example = t("freeDistanceExample", {
    free: distance(EXAMPLE.free),
    trip: distance(EXAMPLE.trip),
    billed: distance(charged),
    price: money(EXAMPLE.pricePerUnit),
    total: money(charged * EXAMPLE.pricePerUnit),
  }).replaceAll(/ ?([×=]) /g, `${NO_BREAK_SPACE}$1${NO_BREAK_SPACE}`);

  return (
    <HelpPopover label={t("freeDistance")}>
      <PopoverDescription>{t("freeDistanceHelp")}</PopoverDescription>
      <p className="text-body-m tabular-nums">{example}</p>
    </HelpPopover>
  );
};
