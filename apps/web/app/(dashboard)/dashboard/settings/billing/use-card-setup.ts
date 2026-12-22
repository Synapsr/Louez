"use client";

import { useEffect, useState } from "react";

import { useMutation } from "@tanstack/react-query";

import { billingSettingsMutations } from "@/lib/queries/billing.queries";

/**
 * "Add a card": opens Stripe Checkout in setup mode, which comes back to the billing
 * settings. `opening` stays on until the browser leaves for Stripe.
 */
export function useCardSetup() {
  const { mutateAsync, isPending } = useMutation(billingSettingsMutations.openCardSetup());
  const [leaving, setLeaving] = useState(false);
  const [failed, setFailed] = useState(false);

  // Back from Stripe with the browser's back button, a page restored from its cache
  // would still say Stripe's page is opening.
  useEffect(() => {
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) setLeaving(false);
    };
    window.addEventListener("pageshow", restored);
    return () => window.removeEventListener("pageshow", restored);
  }, []);

  const start = async () => {
    setFailed(false);
    try {
      const { url } = await mutateAsync({});
      setLeaving(true);
      window.location.assign(url);
    } catch {
      setFailed(true);
    }
  };

  return { start, opening: isPending || leaving, failed };
}
