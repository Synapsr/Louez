"use client";

import { ChevronLeft, ChevronRight, MousePointer2, Plus } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";

import {
  CustomersLineIcon,
  HomeLineIcon,
  MenuLineIcon,
  ReservationsLineIcon,
} from "@louez/ui/icons";
import { cn } from "@louez/utils";

// One illustrative Monday-to-Sunday week, independent of the store and browser time zones.
const week = Array.from({ length: 7 }, (_, index) => new Date(Date.UTC(2027, 0, 11 + index)));

export const V3WelcomeBooking = () => {
  const t = useTranslations("dashboard");
  const format = useFormatter();

  return (
    <span className="relative flex w-60 max-w-full flex-col items-center text-body-s text-foreground md:w-64">
      <span className="z-10 -mb-3 hidden max-w-full items-center gap-s corner-full bg-primary px-l py-m font-heavy text-primary-foreground shadow-key md:flex">
        <Plus className="size-4 shrink-0" />
        <span className="truncate">{t("home.header.cta.addReservation")}</span>
      </span>
      <span className="flex w-full flex-col gap-m corner-l bg-card p-l shadow-raised max-md:pb-xxl md:pt-xxl">
        <span className="flex items-center justify-between gap-m font-heavy">
          <ChevronLeft className="size-4" />
          <span>{format.dateTime(week[0], { month: "long", timeZone: "UTC" })}</span>
          <ChevronRight className="size-4" />
        </span>
        <span className="grid grid-cols-7 text-center font-data tabular-nums">
          {week.map((date, index) => (
            <span key={date.getTime()} className="flex flex-col gap-xs">
              <span className="text-body-xs text-muted-foreground">
                {format.dateTime(date, { weekday: "narrow", timeZone: "UTC" })}
              </span>
              <span
                className={cn(
                  "grid h-7 place-items-center",
                  (index === 2 || index === 4) &&
                    "corner-s bg-primary font-heavy text-primary-foreground",
                  index === 3 && "bg-muted",
                )}
              >
                {date.getUTCDate()}
              </span>
            </span>
          ))}
        </span>
      </span>
      <MousePointer2 className="absolute -bottom-1 left-[62%] hidden size-7 fill-foreground text-card drop-shadow-sm md:block" />
      <span className="relative -mt-5 flex w-56 max-w-full items-center justify-between corner-full bg-card px-l py-xs shadow-key md:hidden">
        <HomeLineIcon className="size-4" />
        <ReservationsLineIcon className="size-4" />
        <Plus className="size-8 corner-full bg-primary p-1.5 text-primary-foreground" />
        <CustomersLineIcon className="size-4" />
        <MenuLineIcon className="size-4" />
        <MousePointer2 className="absolute -bottom-1 left-1/2 size-6 fill-foreground text-card drop-shadow-sm" />
      </span>
    </span>
  );
};
