"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@louez/ui";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@louez/ui";
import { ChevronDown, X } from "lucide-react";
import { dashboardPath } from "@louez/api/platform/links";
import { cn } from "@louez/utils";
import { ULTRA_UPGRADE_HREF } from "@/app/(dashboard)/dashboard/subscription/util.plan-button";
import type { StorePlanLimit } from "@/lib/dashboard/multi-store-metrics";
import { PurchaseEntry } from "@/components/native/purchase-entry";

interface PlanLimitsAlertProps {
  limits: StorePlanLimit[];
  translations: {
    title: string;
    description: string;
    products: string;
    reservationsPerMonth: string;
    customers: string;
    upgrade: string;
  };
}

const limitTypeLabels: Record<
  StorePlanLimit["limitType"],
  keyof PlanLimitsAlertProps["translations"]
> = {
  products: "products",
  reservations: "reservationsPerMonth",
  customers: "customers",
};

/** In ink, red once the limit is reached. */
function getProgressColor(percent: number): string {
  return percent >= 100 ? "bg-destructive" : "bg-foreground";
}

function getDisplayPercent(percent: number): number {
  return Math.min(percent, 100);
}

export function PlanLimitsAlert({ limits, translations }: PlanLimitsAlertProps) {
  const [isDismissed, setIsDismissed] = useState(false);
  const [isOpen, setIsOpen] = useState(true);

  if (limits.length === 0 || isDismissed) {
    return null;
  }

  return (
    <Collapsible open={isOpen} onOpenChange={setIsOpen}>
      {/* The dashboard's own card: the gauges say how close each store is. */}
      <div className="bg-card edge-s corner-xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-l p-xl">
          <div className="flex min-w-0 items-center gap-l">
            <div className="min-w-0">
              <h4 className="text-foreground font-heavy">{translations.title}</h4>
              <p className="text-muted-foreground text-body-m">
                {translations.description.replace("{count}", String(limits.length))}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-xs">
            <CollapsibleTrigger
              render={<Button variant="ghost" size="icon" className="text-muted-foreground" />}
            >
              <ChevronDown
                className={cn("h-4 w-4 transition-transform duration-200", isOpen && "rotate-180")}
              />
              <span className="sr-only">Toggle</span>
            </CollapsibleTrigger>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setIsDismissed(true)}
              className="text-muted-foreground"
            >
              <X className="h-4 w-4" />
              <span className="sr-only">Dismiss</span>
            </Button>
          </div>
        </div>

        {/* Content */}
        <CollapsibleContent>
          <div className="px-xl pb-xl">
            <div className="divide-border/70 divide-y">
              {limits.map((limit, index) => (
                <div
                  key={`${limit.storeId}-${limit.limitType}-${index}`}
                  className="flex flex-wrap items-center gap-x-xl gap-y-l py-l first:pt-zero last:pb-zero sm:flex-nowrap"
                >
                  <div className="min-w-0 flex-1 basis-48 space-y-m">
                    <div className="flex items-center justify-between gap-m">
                      <span className="font-medium text-body-m truncate text-foreground">
                        {limit.storeName}
                      </span>
                      <span
                        className={cn(
                          "text-body-s font-medium whitespace-nowrap tabular-nums",
                          limit.percentUsed >= 100 ? "text-destructive" : "text-muted-foreground",
                        )}
                      >
                        {limit.current}/{limit.limit}{" "}
                        {translations[limitTypeLabels[limit.limitType]]}
                      </span>
                    </div>
                    <div className="bg-muted relative h-1.5 w-full overflow-hidden corner-full">
                      <div
                        className={cn(
                          "h-full corner-full transition-all",
                          getProgressColor(limit.percentUsed),
                        )}
                        style={{
                          width: `${getDisplayPercent(limit.percentUsed)}%`,
                        }}
                      />
                    </div>
                  </div>
                  {/* That store, on Ultra's confirmation: `?store=` makes it the active one. */}
                  <PurchaseEntry>
                    <Button
                      variant="outline"
                      render={
                        <Link href={dashboardPath({ id: limit.storeId }, ULTRA_UPGRADE_HREF)} />
                      }
                      className="shrink-0 max-sm:w-full"
                    >
                      {translations.upgrade}
                    </Button>
                  </PurchaseEntry>
                </div>
              ))}
            </div>
          </div>
        </CollapsibleContent>
      </div>
    </Collapsible>
  );
}
