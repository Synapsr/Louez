"use client";

import { useState } from "react";

import Image from "next/image";

import { Check, Copy, Globe, Share2 } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button, Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@louez/ui";
import { useCopyToClipboard } from "@louez/ui/hooks/use-copy-to-clipboard";

import { useStoreShare } from "@/contexts/store-share-context";
import { canOptimizeImage } from "@/lib/storage/image-optimizer";

const COPIED_FEEDBACK_MS = 1600;

/** "https://maison-pointure.louez.io/" → "maison-pointure.louez.io". */
const displayAddress = (url: string) => {
  try {
    const { host, pathname } = new URL(url);
    return `${host}${pathname === "/" ? "" : pathname}`;
  } catch {
    return url;
  }
};

/** The store's own mark (its favicon, else its logo), or a globe. */
const ShopMark = ({ iconUrl }: { iconUrl: string | null }) => {
  // A mark that fails to load (a deleted file, a dead host) falls back to the
  // globe: never a broken image.
  const [failed, setFailed] = useState(false);

  return (
    <span aria-hidden className="flex size-7 shrink-0 items-center justify-center">
      {iconUrl && !failed ? (
        <span className="relative size-4 overflow-hidden corner-xs">
          <Image
            src={iconUrl}
            unoptimized={!canOptimizeImage(iconUrl)}
            alt=""
            fill
            sizes="16px"
            className="object-contain"
            onError={() => setFailed(true)}
          />
        </span>
      ) : (
        <Globe className="text-muted-foreground size-4" strokeWidth={1.75} />
      )}
    </span>
  );
};

/**
 * The store's public address under the greeting, in a small card: its mark,
 * the address as a link to the storefront, and its two everyday moves as
 * icons (named by their tooltip): copy the link, or open the share sheet
 * (WhatsApp, e-mail, SMS, QR code). The card pads 4px round 28px controls,
 * so every glyph sits about 11px from its edge, and its 12px corner is the
 * buttons' 8 plus that padding. Its edge sits on the greeting's first
 * letter (the ink starts 1.5px into the title's box). No "online" dot: the sidebar's store card
 * already says so. Nothing when there is no public page to share yet.
 */
export const HomeShopLine = ({ iconUrl }: { iconUrl: string | null }) => {
  const t = useTranslations("dashboard.home.shop");
  const share = useStoreShare();
  // A refused copy opens the share sheet instead, where the link can be taken.
  const { copy: copyText, copied } = useCopyToClipboard({
    timeout: COPIED_FEEDBACK_MS,
    onError: () => share.open(),
  });

  if (!share.url) return null;
  const url = share.url;

  const copy = () => {
    void copyText(url);
  };

  const copyLabel = copied ? t("copied") : t("copy");

  return (
    <TooltipProvider>
      <div
        data-home-shop-line
        className="bg-card shadow-card ms-[1.5px] flex max-w-[calc(100%-1.5px)] min-w-0 items-center gap-xxs self-start corner-l p-xs text-body-m"
      >
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          className="text-foreground focus-visible:ring-ring flex h-7 min-w-0 items-center gap-xs corner-m pe-s decoration-foreground/30 underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:outline-none"
        >
          <ShopMark iconUrl={iconUrl} />
          <span data-address className="truncate">
            {displayAddress(url)}
          </span>
        </a>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="icon-xs"
                onClick={copy}
                aria-label={copyLabel}
                className="text-muted-foreground in-[.theme-lagon]:corner-m"
              />
            }
          >
            {copied ? <Check className="text-success size-3.5" /> : <Copy className="size-3.5" />}
          </TooltipTrigger>
          <TooltipContent>{copyLabel}</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="icon-xs"
                onClick={share.open}
                aria-label={t("share")}
                className="text-muted-foreground in-[.theme-lagon]:corner-m"
              />
            }
          >
            <Share2 className="size-3.5" />
          </TooltipTrigger>
          <TooltipContent>{t("share")}</TooltipContent>
        </Tooltip>
        <span aria-live="polite" className="sr-only">
          {copied ? t("copied") : ""}
        </span>
      </div>
    </TooltipProvider>
  );
};
