"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@louez/ui"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@louez/ui"
import { ArrowRight, ChevronDown, X } from "lucide-react"
import { WarningIcon } from "@louez/ui/icons"
import { cn } from "@louez/utils"
import { DashboardIconTile } from "@/components/dashboard/shared/dashboard-icon-tile"
import type { StorePlanLimit } from "@/lib/dashboard/multi-store-metrics"

interface PlanLimitsAlertProps {
  limits: StorePlanLimit[]
  translations: {
    title: string
    description: string
    products: string
    reservationsPerMonth: string
    customers: string
    upgrade: string
  }
}

const limitTypeLabels: Record<
  StorePlanLimit["limitType"],
  keyof PlanLimitsAlertProps["translations"]
> = {
  products: "products",
  reservations: "reservationsPerMonth",
  customers: "customers",
}

function setCurrentStoreCookie(storeId: string) {
  document.cookie = `currentStoreId=${storeId}; path=/; max-age=31536000`
}

/** Three steps: destructive once over, the pending status amber from 90 %, warning below. */
function getProgressColor(percent: number): string {
  if (percent >= 100) return "bg-destructive"
  if (percent >= 90) return "bg-reservation-pending"
  return "bg-warning"
}

function getDisplayPercent(percent: number): number {
  return Math.min(percent, 100)
}

export function PlanLimitsAlert({ limits, translations }: PlanLimitsAlertProps) {
  const router = useRouter()
  const [isDismissed, setIsDismissed] = useState(false)
  const [isOpen, setIsOpen] = useState(true)

  if (limits.length === 0 || isDismissed) {
    return null
  }

  const handleUpgradeClick = (storeId: string) => {
    setCurrentStoreCookie(storeId)
    router.push("/dashboard/settings/subscription")
    router.refresh()
  }

  return (
    <Collapsible open={isOpen} onOpenChange={setIsOpen}>
      {/* An amber-tinted surface (the pending status tone), no border or gradient. */}
      <div className="bg-reservation-pending-soft/60 corner-xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-l p-xl">
          <div className="flex min-w-0 items-center gap-l">
            <DashboardIconTile icon={WarningIcon} accent="pending" />
            <div className="min-w-0">
              <h4 className="text-foreground font-heavy">
                {translations.title}
              </h4>
              <p className="text-muted-foreground text-body-m">
                {translations.description.replace("{count}", String(limits.length))}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-xs">
            <CollapsibleTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon"
                  className="text-muted-foreground hover:text-foreground hover:bg-card/70"
                />
              }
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
              className="text-muted-foreground hover:text-foreground hover:bg-card/70"
            >
              <X className="h-4 w-4" />
              <span className="sr-only">Dismiss</span>
            </Button>
          </div>
        </div>

        {/* Content */}
        <CollapsibleContent>
          <div className="px-xl pb-xl">
            <div className="space-y-m">
              {limits.map((limit, index) => (
                <div
                  key={`${limit.storeId}-${limit.limitType}-${index}`}
                  className={cn(
                    "flex flex-wrap items-center gap-x-xl gap-y-l",
                    "corner-l p-l",
                    "bg-card",
                    "sm:flex-nowrap",
                  )}
                >
                  <div className="min-w-0 flex-1 basis-48 space-y-m">
                    <div className="flex items-center justify-between gap-m">
                      <span className="font-medium text-body-m truncate text-foreground">
                        {limit.storeName}
                      </span>
                      <span
                        className={cn(
                          "text-body-s font-medium whitespace-nowrap tabular-nums",
                          limit.percentUsed >= 100
                            ? "text-destructive"
                            : "text-muted-foreground",
                        )}
                      >
                        {limit.current}/{limit.limit}{" "}
                        {translations[limitTypeLabels[limit.limitType]]}
                      </span>
                    </div>
                    <div className="bg-muted relative h-2 w-full overflow-hidden corner-full">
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
                  <Button
                    variant="outline"
                    onClick={() => handleUpgradeClick(limit.storeId)}
                    className="shrink-0 max-sm:w-full"
                  >
                    {translations.upgrade}
                    <ArrowRight className="ml-s h-3.5 w-3.5" />
                  </Button>
                </div>
              ))}
            </div>
          </div>
        </CollapsibleContent>
      </div>
    </Collapsible>
  )
}
