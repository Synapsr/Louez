"use client";

import { useState } from "react";

import { log } from "evlog/next/client";
import { Copy, Link2, Mail, MessageCircle, QrCode } from "lucide-react";
import { useTranslations } from "next-intl";

import type { Partner } from "@louez/api/contracts/partners";
import {
  Button,
  Card,
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  toastManager,
} from "@louez/ui";
import { useCopyToClipboard } from "@louez/ui/hooks/use-copy-to-clipboard";
import { cn } from "@louez/utils";

import { QrPoster } from "@/components/dashboard/visibility/qr-poster";
import { toDisplayUrl } from "@/components/dashboard/visibility/util.poster";

import type { PartnerShareChannel } from "./use-partners-analytics";

interface PartnerLinkCardProps {
  partner: Partner;
  storeName: string;
  link: string;
  /** The ready message: the link, the rule and the partner's space. */
  message: string;
  /** The store's colour and logo, for the partner's poster. */
  accentColor: string | null;
  logoUrl: string | null;
  onShared: (channel: PartnerShareChannel) => void;
  className?: string;
}

/**
 * The partner's link, ready to copy, and its kit: the QR poster, the ready
 * message by e-mail or WhatsApp. Narrow: it lives in the page's side column.
 */
export const PartnerLinkCard = ({
  partner,
  storeName,
  link,
  message,
  onShared,
  accentColor,
  logoUrl,
  className,
}: PartnerLinkCardProps) => {
  const t = useTranslations("dashboard.partners.link");
  const [posterOpen, setPosterOpen] = useState(false);

  const { copy } = useCopyToClipboard({
    onCopy: () => {
      onShared("copy");
      toastManager.add({ title: t("copied"), type: "success" });
    },
    onError: (error) => log.warn({ action: "partner_link_copy_failed", error: String(error) }),
  });

  const open = (channel: PartnerShareChannel, href: string) => {
    onShared(channel);
    window.open(href, "_blank", "noopener,noreferrer");
  };

  const subject = t("emailSubject", { store: storeName });
  const email = partner.contact.email ?? "";

  const kit = [
    {
      key: "poster",
      icon: QrCode,
      label: t("poster"),
      tint: "bg-muted text-foreground",
      onClick: () => setPosterOpen(true),
    },
    {
      key: "email",
      icon: Mail,
      label: t("sendEmail"),
      tint: "bg-muted text-foreground",
      onClick: () =>
        open(
          "email",
          `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`,
        ),
    },
    {
      key: "whatsapp",
      icon: MessageCircle,
      label: "WhatsApp",
      tint: "bg-[#25d366]/12 text-[#128c4a] dark:text-[#4ade80]",
      onClick: () => open("whatsapp", `https://wa.me/?text=${encodeURIComponent(message)}`),
    },
  ] as const;

  return (
    <Card className={cn("gap-zero overflow-hidden p-zero", className)}>
      <div className="px-xl pt-xl sm:px-xxl sm:pt-xxl">
        <h2 className="font-heavy">{t("title")}</h2>
        <p className="text-muted-foreground mt-xs text-body-s text-pretty">
          {t("description", { partner: partner.name })}
        </p>
      </div>

      {/* The link itself, on the Lagon Ciel (still) like the posters it ends
          up on: a white pill on a cover, flat (no glass, no tinted shadow). */}
      <div className="sky sky-ciel-lagon relative isolate mx-m mt-l overflow-hidden corner-m p-l">
        <div
          className={cn(
            "flex items-center gap-m",
            "corner-full py-xs pr-xs pl-xl",
            "bg-card shadow-hairline",
          )}
        >
          <Link2 aria-hidden className="text-muted-foreground size-3.5 shrink-0" />
          <p className="min-w-0 flex-1 truncate text-body-m font-medium" title={link}>
            {toDisplayUrl(link)}
          </p>
          <Button className="shrink-0" onClick={() => void copy(link)} size="sm">
            <Copy />
            {t("copy")}
          </Button>
        </div>
      </div>

      {/* Its kit: three ways to hand it over. */}
      <div className="grid grid-cols-3 gap-m p-m pt-l">
        {kit.map(({ key, icon: Icon, label, tint, onClick }) => (
          <button
            className="hover:bg-muted focus-visible:ring-ring flex min-w-0 flex-col items-center gap-s corner-l px-xs py-l transition-colors focus-visible:ring-2 focus-visible:outline-none active:scale-[0.97]"
            key={key}
            onClick={onClick}
            type="button"
          >
            <span className={cn("flex size-9 items-center justify-center corner-full", tint)}>
              <Icon className="size-4" />
            </span>
            <span className="max-w-full truncate text-body-s font-medium">{label}</span>
          </button>
        ))}
      </div>

      <Dialog open={posterOpen} onOpenChange={setPosterOpen}>
        <DialogPopup className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("posterTitle", { partner: partner.name })}</DialogTitle>
            <DialogDescription>{t("posterDescription")}</DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <QrPoster
              storeName={storeName}
              url={link}
              fileName={`${t("posterFileName")}-${partner.code}`}
              onSave={() => onShared("qr")}
              accentColor={accentColor}
              logoUrl={logoUrl}
              recommendedBy={t("posterRecommended", { partner: partner.name })}
            />
          </DialogPanel>
        </DialogPopup>
      </Dialog>
    </Card>
  );
};
