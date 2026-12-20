"use client";

import Link from "next/link";

import { Button } from "@louez/ui";
import { cn } from "@louez/utils";

import { ULTRA_UPGRADE_HREF } from "@/app/(dashboard)/dashboard/subscription/util.plan-button";
import ultraStyles from "@/components/dashboard/ultra/ultra-look.module.css";
import { UltraMark } from "@/components/dashboard/ultra/ultra-mark";
import { PurchaseEntry } from "@/components/native/purchase-entry";

interface MultiStoreLockedProps {
  title: string;
  /** Names the plan that opens it: never shown inside the Louez app. */
  description: string;
  /** The same without the plan, for the Louez app (lib/native/purchases.ts). */
  inAppDescription: string;
  upgradeLabel: string;
  backLabel: string;
}

/**
 * Gate shown on /multi-store when the user does not own at least one Ultra store.
 * Switching between stores via the header remains open to everyone. Inside
 * the Louez app it names no plan and offers none.
 */
export const MultiStoreLocked = ({
  title,
  description,
  inAppDescription,
  upgradeLabel,
  backLabel,
}: MultiStoreLockedProps) => {
  return (
    <div
      data-layout="hero"
      className={cn(
        "relative isolate overflow-hidden corner-l p-xxl shadow-card",
        ultraStyles.prisme,
        ultraStyles.grain,
      )}
    >
      <div className="flex flex-col items-start justify-between gap-xl sm:flex-row sm:items-center">
        <div className="max-w-xl space-y-m">
          <UltraMark />
          <div className="space-y-xs">
            <h2 className="text-display-xxs font-heavy text-white">{title}</h2>
            <p className="text-body-m text-white/75">
              <PurchaseEntry fallback={inAppDescription}>{description}</PurchaseEntry>
            </p>
          </div>
        </div>
        <div className="flex w-full shrink-0 flex-col gap-m sm:w-auto sm:flex-row">
          <Button
            render={<Link href="/dashboard" />}
            variant="ghost"
            className="text-white hover:bg-white/10 hover:text-white"
          >
            {backLabel}
          </Button>
          <PurchaseEntry>
            <Button
              render={<Link href={ULTRA_UPGRADE_HREF} />}
              variant="outline"
              className="border-transparent bg-white text-neutral-950 hover:bg-white/90"
            >
              {upgradeLabel}
            </Button>
          </PurchaseEntry>
        </div>
      </div>
    </div>
  );
};
