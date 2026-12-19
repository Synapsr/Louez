"use client";

import { Check, Globe } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";
import { useCopyToClipboard } from "@louez/ui/hooks/use-copy-to-clipboard";

import { useStoreShare } from "@/contexts/store-share-context";

const COPIED_FEEDBACK_MS = 1600;

/**
 * The store's public link, in sight, copied in one click, and beside the copy
 * the back office's one share sheet (store-share-context.tsx), all in one
 * piece: the first-day path's share step, put forward (first-day-path.tsx).
 */
export const ShareStoreLink = () => {
  const t = useTranslations("dashboard.home");
  const share = useStoreShare();
  // A refused copy opens the share sheet instead, where the link can be taken.
  const { copy, copied } = useCopyToClipboard({
    timeout: COPIED_FEEDBACK_MS,
    onError: share.open,
  });
  if (!share.url) return null;
  const storeUrl = share.url;
  const shownUrl = storeUrl.replace(/^https?:\/\//, "").replace(/\/$/, "");

  return (
    <div className="bg-muted flex w-full items-center gap-xs corner-full py-xs ps-l pe-xs">
      <Globe aria-hidden className="text-muted-foreground size-4 shrink-0" />
      <span className="ms-xs min-w-0 flex-1 truncate text-start text-body-m">{shownUrl}</span>
      <Button size="sm" variant="ghost" className="shrink-0" onClick={share.open}>
        {t("storefront.share")}
      </Button>
      <Button size="sm" className="shrink-0" onClick={() => void copy(storeUrl)}>
        {copied && <Check />}
        {copied ? t("share.copied") : t("share.copyLink")}
      </Button>
    </div>
  );
};
