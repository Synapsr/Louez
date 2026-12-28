import { createTranslator } from "next-intl";

import type { LateFeeRule } from "@louez/types";
import { formatCurrency } from "@louez/utils";

import type { Locale } from "@/i18n/config";
import { getConfiguredFormatLocale } from "@/lib/i18n/configured-format-locale";
import { lateFeeTerms } from "@/lib/reservations/util.late-fee-terms";
import { formatStoreDate } from "@/lib/utils/store-date";
import type { ContractTranslations } from "./contract";
import fr from "@/messages/fr.json";
import en from "@/messages/en.json";
import it from "@/messages/it.json";
import nl from "@/messages/nl.json";
import pt from "@/messages/pt.json";
import de from "@/messages/de.json";
import es from "@/messages/es.json";
import pl from "@/messages/pl.json";
import zh from "@/messages/zh.json";
import ja from "@/messages/ja.json";
import ru from "@/messages/ru.json";
import id from "@/messages/id.json";
import ko from "@/messages/ko.json";

const messages = { fr, en, it, nl, pt, de, es, pl, zh, ja, ru, id, ko };

export const getContractTranslations = (locale: Locale): ContractTranslations =>
  messages[locale].contract;

/**
 * "Pickup day not billed · billed Sat 6 Jun to Sun 7 Jun (2 days)": the days
 * a reservation that does not bill its pickup day is billed for, in the
 * contract's language. The billed period ends at midnight after the return
 * day, so its last instant is that day.
 */
export const formatContractPickupDayUnbilled = (
  locale: Locale,
  billedPeriod: { start: Date; end: Date; days: number; timezone: string },
): string =>
  createTranslator({ locale, messages: messages[locale], namespace: "contract.period" })(
    "pickupDayUnbilled",
    {
      start: formatStoreDate(billedPeriod.start, billedPeriod.timezone, "WEEKDAY_DATE", locale),
      end: formatStoreDate(
        new Date(billedPeriod.end.getTime() - 1),
        billedPeriod.timezone,
        "WEEKDAY_DATE",
        locale,
      ),
      days: billedPeriod.days,
    },
  );

/**
 * What a late return costs, by the rule the reservation keeps since its
 * creation: one of the contract's conditions, in its language.
 */
export const formatContractLateFee = (locale: Locale, rule: LateFeeRule, currency: string) => {
  // Its sentences alone: a translator typed on the whole catalogue costs minutes to check.
  const words: { terms: Record<string, string> } = messages[locale].common.lateFee;
  const t = createTranslator({ locale, messages: { terms: words.terms } });
  const formatLocale = getConfiguredFormatLocale(locale).intl;
  return (
    lateFeeTerms(rule, {
      t: (key, values) => t(key, values),
      money: (amount) => formatCurrency(amount, currency, formatLocale),
      locale: formatLocale,
    })
      .join(" ")
      // The document's font has no glyph for the no-break spaces of amounts and durations.
      .replace(/[\u00a0\u202f]/g, " ")
  );
};

/** The mark across every page of a test reservation's contract: "TEST — sans valeur". */
export const getContractTestWatermark = (locale: Locale): string =>
  messages[locale].storefront.testMode.contractWatermark;
