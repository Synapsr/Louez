"use client";

import { useId, useState, type ReactNode } from "react";

import { log } from "evlog/next/client";
import { useTranslations } from "next-intl";

import type { VisitSource } from "@louez/api/contracts/visibility";
import {
  Button,
  Combobox,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
  Textarea,
} from "@louez/ui";
import { useCopyToClipboard } from "@louez/ui/hooks/use-copy-to-clipboard";
import { CheckIcon, CopyIcon, LinkIcon, MailIcon, StoreIcon } from "@louez/ui/icons";

import { ProductImage } from "@/components/product/product-image";
import { SocialNetworkIcon } from "@/components/shared/social-network-icon";
import { withVisitSource } from "@/lib/visibility/util.visit-source";

import { useVisibilityAnalytics, type VisibilityPlacement } from "./use-visibility-analytics";

const COPIED_FEEDBACK_MS = 2000;
const STORE_TARGET = "store";

/** Facebook's round « f » (Simple Icons, CC0), filled in its blue below. */
const FACEBOOK_PATH =
  "M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a8.68 8.68 0 0 1 1.141.195v3.325a8.623 8.623 0 0 0-.653-.036 26.805 26.805 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.686 1.686 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.386 2.103-.287 1.564h-3.246v8.245C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647Z";

/** A speech bubble, the SMS apps' shape, in the green they share. */
const SmsGlyph = () => (
  <svg aria-hidden viewBox="0 0 24 24" className="size-4 shrink-0 text-[#34C759]">
    <path
      fill="currentColor"
      d="M12 2.5C6.2 2.5 1.5 6.4 1.5 11.2c0 2.7 1.5 5.1 3.9 6.7-.2 1.4-.9 2.7-1.9 3.6 2.1 0 3.9-.8 5.2-2 1 .3 2.1.4 3.3.4 5.8 0 10.5-3.9 10.5-8.7S17.8 2.5 12 2.5Z"
    />
  </svg>
);

/** A product the loueur can share on its own: its name, its first photo and its page. */
export interface ShareableProduct {
  id: string;
  name: string;
  imageUrl: string | null;
  url: string;
}

interface TargetItem {
  value: string;
  label: string;
  imageUrl: string | null;
}

interface SharePanelProps {
  storeId: string;
  storeName: string;
  storeUrl: string;
  /** When given, the loueur may share one product's page instead of the store, in the catalogue's order. */
  products?: readonly ShareableProduct[];
  placement: VisibilityPlacement;
}

type CopyKind = "link" | "message";

/** Every channel's link carries its own `?via=`: the bare link in the text becomes the channel's one. */
const withChannelLink = (message: string, baseUrl: string, channelUrl: string) =>
  message.includes(baseUrl)
    ? message.replaceAll(baseUrl, channelUrl)
    : `${message.trimEnd()}\n${channelUrl}`;

/**
 * The store's link (or a product's) and a message the loueur may rewrite,
 * sent through their own apps. Every link carries its channel (`?via=`), so
 * the visits it brings are counted for it on the "Se faire connaître" page.
 */
export const SharePanel = ({
  storeId,
  storeName,
  storeUrl,
  products = [],
  placement,
}: SharePanelProps) => {
  const t = useTranslations("dashboard.visibility.share");
  const analytics = useVisibilityAnalytics(storeId);
  const targetLabelId = useId();
  const messageId = useId();
  const [targetId, setTargetId] = useState(STORE_TARGET);
  // null while the loueur keeps the proposed text; their own once they type.
  const [customMessage, setCustomMessage] = useState<string | null>(null);
  // The hook says how long « Copié » shows; which of the two buttons says it is ours.
  const [copiedKind, setCopiedKind] = useState<CopyKind | null>(null);
  const clipboard = useCopyToClipboard({
    timeout: COPIED_FEEDBACK_MS,
    onError: (error) => log.warn({ action: "visibility_share_copy_failed", error: String(error) }),
  });
  const copied = clipboard.copied ? copiedKind : null;

  const product = products.find((candidate) => candidate.id === targetId) ?? null;
  const baseUrl = product?.url ?? storeUrl;
  const target = product ? "product" : "store";

  const proposedMessage = product
    ? t("messageProduct", { productName: product.name, storeName, url: baseUrl })
    : t("messageStore", { storeName, url: baseUrl });
  const message = customMessage ?? proposedMessage;
  const messageFor = (channel: VisitSource) =>
    withChannelLink(message, baseUrl, withVisitSource(baseUrl, channel));

  const storeItem: TargetItem = { value: STORE_TARGET, label: t("targetStore"), imageUrl: null };
  const items: TargetItem[] = [
    storeItem,
    ...products.map((candidate) => ({
      value: candidate.id,
      label: candidate.name,
      imageUrl: candidate.imageUrl,
    })),
  ];
  const selected = items.find((item) => item.value === targetId) ?? storeItem;

  const choose = (item: TargetItem | null) => {
    setTargetId(item?.value ?? STORE_TARGET);
    // Another page, another proposed text: a rewritten one named the old link.
    setCustomMessage(null);
  };

  const used = (channel: VisitSource) => analytics.shareUsed(placement, channel, target);

  const open = (channel: VisitSource, href: string) => {
    used(channel);
    window.open(href, "_blank", "noopener,noreferrer");
  };

  const copy = async (kind: CopyKind) => {
    // Named before the copy settles, so « Copié » never shows on the other button.
    setCopiedKind(kind);
    const text = kind === "link" ? withVisitSource(baseUrl, "copy") : messageFor("copy");
    if (await clipboard.copy(text)) used("copy");
  };

  const channels: { key: string; label: string; icon: ReactNode; onClick: () => void }[] = [
    {
      key: "whatsapp",
      label: "WhatsApp",
      icon: <SocialNetworkIcon network="whatsapp" className="size-4 text-[#25D366]" />,
      onClick: () =>
        open("whatsapp", `https://wa.me/?text=${encodeURIComponent(messageFor("whatsapp"))}`),
    },
    {
      key: "sms",
      label: "SMS",
      icon: <SmsGlyph />,
      onClick: () => open("sms", `sms:?&body=${encodeURIComponent(messageFor("sms"))}`),
    },
    {
      key: "email",
      label: t("email"),
      icon: <MailIcon aria-hidden className="size-4" />,
      onClick: () =>
        open(
          "email",
          `mailto:?subject=${encodeURIComponent(t("emailSubject", { storeName }))}&body=${encodeURIComponent(messageFor("email"))}`,
        ),
    },
    {
      key: "facebook",
      label: "Facebook",
      icon: (
        <svg aria-hidden viewBox="0 0 24 24" className="size-4 shrink-0 text-[#0866FF]">
          <path fill="currentColor" d={FACEBOOK_PATH} />
        </svg>
      ),
      onClick: () =>
        open(
          "facebook",
          `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(withVisitSource(baseUrl, "facebook"))}`,
        ),
    },
  ];

  return (
    <div className="space-y-xl">
      {products.length > 0 && (
        <div className="space-y-s">
          <p id={targetLabelId} className="text-body-m font-medium">
            {t("target")}
          </p>
          <Combobox<TargetItem>
            items={items}
            value={selected}
            onValueChange={choose}
            isItemEqualToValue={(item, value) => item.value === value.value}
          >
            <ComboboxInput
              aria-labelledby={targetLabelId}
              placeholder={t("targetSearch")}
              // A photo is wider than the icon the field's inset is made for:
              // more room, so the name does not touch it.
              className={
                selected.value === STORE_TARGET
                  ? undefined
                  : "*:data-[slot=combobox-input]:ps-[2.75rem]!"
              }
              startAddon={
                selected.value === STORE_TARGET ? (
                  <StoreIcon />
                ) : (
                  <ProductImage
                    alt=""
                    src={selected.imageUrl}
                    containerClassName="size-6 aspect-square rounded-sm"
                  />
                )
              }
            />
            <ComboboxPopup>
              <ComboboxEmpty>{t("targetEmpty")}</ComboboxEmpty>
              <ComboboxList>
                {(item: TargetItem) => (
                  <ComboboxItem key={item.value} value={item}>
                    <span className="flex min-w-0 items-center gap-m">
                      {item.value === STORE_TARGET ? (
                        <span className="text-muted-foreground flex h-7 w-9 shrink-0 items-center justify-center">
                          <StoreIcon className="size-4" />
                        </span>
                      ) : (
                        <ProductImage
                          alt=""
                          src={item.imageUrl}
                          containerClassName="h-7 shrink-0 rounded-sm"
                        />
                      )}
                      <span className="truncate">{item.label}</span>
                    </span>
                  </ComboboxItem>
                )}
              </ComboboxList>
            </ComboboxPopup>
          </Combobox>
        </div>
      )}

      <div className="space-y-s">
        <div className="flex items-baseline justify-between gap-m">
          <label htmlFor={messageId} className="text-body-m font-medium">
            {t("messageLabel")}
          </label>
          {customMessage !== null && customMessage !== proposedMessage && (
            <Button size="xs" variant="ghost" onClick={() => setCustomMessage(null)}>
              {t("messageReset")}
            </Button>
          )}
        </div>
        <Textarea
          id={messageId}
          value={message}
          onChange={(event) => setCustomMessage(event.target.value)}
          className="min-h-24"
        />
      </div>

      <div className="space-y-s">
        <p className="text-body-m font-medium">{t("sendLabel")}</p>
        <div className="grid grid-cols-2 gap-s">
          {channels.map((channel) => (
            <Button
              key={channel.key}
              variant="outline"
              className="justify-start"
              onClick={channel.onClick}
            >
              {channel.icon}
              {channel.label}
            </Button>
          ))}
          <Button variant="outline" className="justify-start" onClick={() => void copy("message")}>
            {copied === "message" ? (
              <CheckIcon aria-hidden className="text-success-ink size-4" />
            ) : (
              <CopyIcon aria-hidden className="size-4" />
            )}
            {copied === "message" ? t("copied") : t("copyMessage")}
          </Button>
          <Button variant="outline" className="justify-start" onClick={() => void copy("link")}>
            {copied === "link" ? (
              <CheckIcon aria-hidden className="text-success-ink size-4" />
            ) : (
              <LinkIcon aria-hidden className="size-4" />
            )}
            {copied === "link" ? t("copied") : t("copyLink")}
          </Button>
        </div>
      </div>
    </div>
  );
};
