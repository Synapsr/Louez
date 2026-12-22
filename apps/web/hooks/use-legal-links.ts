"use client";

import { useCallback, type MouseEvent } from "react";

import { useLocale } from "next-intl";

import { FileTextIcon, ShieldCheckIcon } from "@louez/ui/icons";

import { useInstanceConfig } from "@/components/instance-provider";
import { useNativeApp } from "@/hooks/use-native-app";
import { legalLinks, type LegalLinkId } from "@/lib/legal/legal-links";
import { openExternal } from "@/lib/native/capabilities";

const ICONS = { privacy: ShieldCheckIcon, terms: FileTextIcon } satisfies Record<
  LegalLinkId,
  unknown
>;

/**
 * The legal pages of the account menus (`legalLinks`), each with its icon, and what a click on
 * one does: a new tab on the web; in the Louez app, the in-app browser, even
 * for a page of the instance itself (a standalone instance's `/privacy`),
 * which the app would otherwise load over the Menu tab.
 */
export const useLegalLinks = () => {
  const locale = useLocale();
  const { standalone, billingEnabled } = useInstanceConfig();
  const { isNativeApp } = useNativeApp();

  const onOpen = useCallback(
    (event: MouseEvent<HTMLAnchorElement>) => {
      // Another site is already sent to the in-app browser (use-native-link-routing).
      if (!isNativeApp || event.defaultPrevented) return;
      event.preventDefault();
      void openExternal(event.currentTarget.href);
    },
    [isNativeApp],
  );

  const links = legalLinks({ standalone, billingEnabled, locale }).map((link) => ({
    ...link,
    icon: ICONS[link.id],
  }));
  return { links, onOpen };
};
