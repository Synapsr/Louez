"use client";

import { ArrowDownRight, ArrowUpRight, Clock3 } from "lucide-react";
import { useTranslations } from "next-intl";

import { LogoIcon } from "@louez/ui";
import { CustomersLineIcon, HomeLineIcon, ReservationsLineIcon } from "@louez/ui/icons";
import { cn } from "@louez/utils";

/** The agenda and one request waiting for the owner's attention. */
export const V3WelcomeAgenda = () => {
  const t = useTranslations("dashboard");

  return (
    <span className="relative flex w-56 max-w-full pb-l text-body-s text-foreground md:w-72">
      <span className="flex w-full overflow-hidden corner-l bg-card shadow-raised">
        <span className="hidden w-12 shrink-0 flex-col items-center gap-m bg-sidebar py-l md:flex">
          <LogoIcon size={20} />
          <HomeLineIcon className="size-6 corner-s bg-foreground/10 p-1" />
          <ReservationsLineIcon className="size-4 text-muted-foreground" />
          <CustomersLineIcon className="size-4 text-muted-foreground" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-m px-xl pt-l pb-xxl">
          <span className="flex items-center gap-m text-body-m font-heavy">
            <LogoIcon className="md:hidden" size={18} />
            <span className="truncate">{t("home.today.title")}</span>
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
              <Icon className={cn("size-6 shrink-0 corner-full p-1", tone)} strokeWidth={2.5} />
              <span className="truncate">{label}</span>
            </span>
          ))}
        </span>
      </span>
      <span className="absolute -bottom-1 -right-2 flex max-w-full items-center gap-m corner-m bg-card px-l py-m font-heavy shadow-key ring-1 ring-foreground/5 sm:-right-4">
        <Clock3 className="size-5 shrink-0 corner-full bg-warning/20 p-1" />
        <span className="truncate">{t("sidebar.pendingRequests", { count: 1 })}</span>
      </span>
    </span>
  );
};
