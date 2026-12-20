"use client";

import Link from "next/link";

import { ArrowRight, Clock } from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge } from "@louez/ui";
import { cn } from "@louez/utils";

import { DashboardIconTile } from "@/components/dashboard/shared/dashboard-icon-tile";
import { useReservationPolling } from "@/contexts/reservation-polling-context";

interface PendingReservationsAlertProps {
  className?: string;
  onNavigate?: () => void;
}

export function PendingReservationsAlert({ className, onNavigate }: PendingReservationsAlertProps) {
  const { pendingCount } = useReservationPolling();
  const t = useTranslations("dashboard.pendingAlert");

  // Don't show if no pending reservations
  if (pendingCount === 0) return null;

  return (
    <Link
      href="/dashboard/reservations?status=pending"
      onClick={onNavigate}
      className={cn(
        "group flex items-center gap-l",
        "corner-l p-m",
        "transition-all duration-200",
        // A white card like the referral widget: the pending tile and the
        // count say "waiting", no orange wash.
        "bg-card shadow-hairline hover:shadow-hairline-hover",
        "animate-in fade-in slide-in-from-bottom-2 duration-300",
        className,
      )}
    >
      {/* Icon with pulse animation */}
      <div className="relative flex">
        <DashboardIconTile icon={Clock} accent="pending" />
        {/* The count, the notification Badge, a ping behind it */}
        <span className="absolute -top-1 -right-1 flex">
          <span
            className={cn(
              "absolute inset-0",
              "corner-full",
              "bg-info animate-ping opacity-75",
              "motion-reduce:animate-none",
            )}
          />
          <Badge size="count" variant="notification">
            {pendingCount > 9 ? "9+" : pendingCount}
          </Badge>
        </span>
      </div>

      {/* Text */}
      <div className="min-w-0 flex-1">
        <p className="text-body-m font-medium text-foreground">
          {pendingCount === 1 ? t("singlePending") : t("multiplePending", { count: pendingCount })}
        </p>
        {/*  <p className="text-xs text-muted-foreground">
          {t('clickToView')}
        </p> */}
      </div>

      {/* Arrow */}
      <ArrowRight className="text-muted-foreground h-4 w-4 transition-transform group-hover:translate-x-1" />
    </Link>
  );
}
