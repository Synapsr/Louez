"use client";

import { useTranslations } from "next-intl";

import type { TimeOfDay } from "@/lib/dashboard/util.store-day";

interface HomeHeaderProps {
  firstName: string;
  timeOfDay: TimeOfDay;
}

/**
 * The home's greeting, and only that: what needs the owner is in the cards
 * below, so a sentence repeating it here added nothing.
 */
export const HomeHeader = ({ firstName, timeOfDay }: HomeHeaderProps) => {
  const t = useTranslations("dashboard.home");

  return (
    <h1 className="min-w-0 text-body-xl font-heavy text-balance sm:text-body-xxl">
      {firstName
        ? t(`header.greeting.${timeOfDay}`, { name: firstName })
        : t(`header.greeting.${timeOfDay}Anonymous`)}
    </h1>
  );
};
