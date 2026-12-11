"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { ExternalLink } from "lucide-react";

import { Button, toastManager } from "@louez/ui";

import { useStoreHasPermission } from "@/contexts/store-context";
import { testReservationQueries } from "@/lib/queries/test-reservations.queries";

import { openTestStorefront } from "./util.open-test-storefront";

/**
 * What starting the test does: open the test reservation still running, or
 * start one (the storefront opens in test mode in a new tab). Null when the
 * user may not start one. Shared by the button and the home's offer card.
 */
export type TestReservationAction =
  | { label: string; href: string }
  | { label: string; onClick: () => void; pending: boolean };

export const useTestReservationAction = (): TestReservationAction | null => {
  const t = useTranslations("dashboard.testReservation");
  const router = useRouter();
  const queryClient = useQueryClient();
  const canWrite = useStoreHasPermission("write");
  const [isPending, setIsPending] = useState(false);
  const { data } = useQuery(testReservationQueries.get());
  const existingReservationId = data?.reservation?.id;

  if (existingReservationId) {
    return { label: t("resume"), href: `/dashboard/reservations/${existingReservationId}` };
  }

  if (!canWrite) return null;

  const handleStart = async () => {
    setIsPending(true);
    try {
      const result = await openTestStorefront();
      if ("existing" in result) router.push(`/dashboard/reservations/${result.existing}`);
    } catch {
      toastManager.add({ title: t("startError"), type: "error" });
    } finally {
      setIsPending(false);
      void queryClient.invalidateQueries({ queryKey: testReservationQueries.key() });
    }
  };

  return { label: t("start"), onClick: () => void handleStart(), pending: isPending };
};

interface StartTestReservationButtonProps {
  size?: "sm" | "default";
  className?: string;
}

/** "Faire une réservation test", or "Reprendre la réservation test" (outline) while one runs. */
export const StartTestReservationButton = ({
  size = "default",
  className,
}: StartTestReservationButtonProps) => {
  const action = useTestReservationAction();
  if (!action) return null;

  if ("href" in action) {
    return (
      <Button
        size={size}
        variant="outline"
        className={className}
        render={<Link href={action.href} />}
      >
        {action.label}
      </Button>
    );
  }

  return (
    <Button size={size} className={className} isPending={action.pending} onClick={action.onClick}>
      {action.label}
      <ExternalLink />
    </Button>
  );
};
