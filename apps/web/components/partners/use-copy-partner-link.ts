"use client";

import { useCallback } from "react";

import { log } from "evlog/next/client";
import { useTranslations } from "next-intl";

import { toastManager } from "@louez/ui";
import { useCopyToClipboard } from "@louez/ui/hooks/use-copy-to-clipboard";

/** Copies the partner's link, and says so. */
export const useCopyPartnerLink = (link: string) => {
  const t = useTranslations("partnerSpace.link");
  const { copy } = useCopyToClipboard({
    onCopy: () => toastManager.add({ title: t("copied"), type: "success" }),
    onError: (error) =>
      log.warn({ action: "partner_space_link_copy_failed", error: String(error) }),
  });
  return useCallback(() => copy(link), [copy, link]);
};
