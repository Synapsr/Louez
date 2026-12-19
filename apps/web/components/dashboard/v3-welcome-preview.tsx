"use client";

import { ArrowDownRight, ArrowUpRight, MousePointer2, Plus } from "lucide-react";
import { useTranslations } from "next-intl";

import { LogoIcon } from "@louez/ui";
import {
  CustomersLineIcon,
  HelpLineIcon,
  HomeLineIcon,
  MenuLineIcon,
  ReservationsLineIcon,
} from "@louez/ui/icons";
import { cn } from "@louez/utils";

/** A miniature of today's agenda. The pointer follows the real support entry point. */
export const V3WelcomePreview = () => {
  const t = useTranslations("dashboard");
  return (
    <span className="relative flex w-56 max-w-full flex-col corner-l bg-card text-body-xs text-foreground shadow-raised md:h-28 md:w-64 md:flex-row [@media(max-height:700px)]:scale-85">
      <span className="hidden w-20 flex-col items-start gap-m corner-l-l bg-sidebar p-l md:flex">
        <LogoIcon size={18} />
        <span className="flex items-center gap-xs">
          <HomeLineIcon className="size-3" />
          <span className="h-1 w-7 corner-full bg-foreground/15" />
        </span>
        <span className="flex items-center gap-xs">
          <ReservationsLineIcon className="size-3" />
          <span className="h-1 w-9 corner-full bg-foreground/15" />
        </span>
      </span>
      <span className="flex min-w-0 flex-1 flex-col justify-between gap-xs p-m md:p-l">
        <span className="flex items-center justify-between font-heavy text-body-s">
          {t("home.today.title")}
          <Plus className="hidden size-5 corner-s bg-primary p-1 text-primary-foreground md:block" />
        </span>
        {[
          {
            time: "09:00",
            icon: ArrowUpRight,
            tone: "bg-success/12 text-success",
            label: t("home.today.agenda.departure"),
          },
          {
            time: "14:30",
            icon: ArrowDownRight,
            tone: "bg-accent text-primary-ink",
            label: t("home.today.agenda.return"),
          },
        ].map(({ time, icon: Icon, tone, label }) => (
          <span key={time} className="flex items-center gap-m font-medium">
            <span className="font-data tabular-nums">{time}</span>
            <Icon className={cn("size-5 shrink-0 corner-full p-1", tone)} strokeWidth={2.5} />
            <span className="truncate">{label}</span>
            <span className="ml-auto h-1 w-9 corner-full bg-foreground/10" />
          </span>
        ))}
      </span>
      <span className="flex items-center justify-between gap-s corner-b-l bg-sidebar px-m py-s pr-20 md:hidden">
        <HomeLineIcon className="size-3.5" />
        <ReservationsLineIcon className="size-3.5" />
        <Plus className="size-5 corner-full bg-primary p-1 text-primary-foreground" />
        <CustomersLineIcon className="size-3.5" />
      </span>
      <span className="absolute -right-1 bottom-1 flex items-center gap-s corner-m bg-card px-m py-s font-heavy text-body-s shadow-key md:-left-2 md:right-auto md:bottom-2 md:px-l md:py-m">
        <HelpLineIcon className="hidden size-4 md:block" />
        <MenuLineIcon className="size-4 md:hidden" />
        <span className="hidden md:inline">{t("sidebar.help")}</span>
        <span className="md:hidden">{t("navigation.menu")}</span>
        <MousePointer2 className="absolute -right-2 -bottom-3 size-5 fill-foreground text-card drop-shadow-sm" />
      </span>
    </span>
  );
};
