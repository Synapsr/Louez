"use client";

import { useEffect } from "react";

import { useRouter } from "next/navigation";

/**
 * Sends the old edit page to the product page, keeping the fragment: the
 * server redirect drops it, and `#section-pricing` is what opens the
 * Tarification tab. Without one, the link was « Modifier »: Produit opens.
 */
export const RedirectWithHash = ({ to }: { to: string }) => {
  const router = useRouter();

  useEffect(() => {
    // A bare « Modifier » link means editing: the Produit tab.
    router.replace(`${to}${window.location.hash || "#section-product"}`);
  }, [router, to]);

  return null;
};
