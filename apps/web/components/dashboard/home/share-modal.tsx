"use client";

import { useEffect, useState } from "react";

import Link from "next/link";

import {
  Check,
  ChevronRight,
  Copy,
  Download,
  Facebook,
  Mail,
  MapPin,
  MessageCircle,
  QrCode,
  Share2,
  Smartphone,
} from "lucide-react";
import { log } from "evlog/next/client";
import { useTranslations } from "next-intl";

import type { VisitSource } from "@louez/api/contracts/visibility";

import {
  Button,
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogIcon,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  Label,
  Textarea,
} from "@louez/ui";

import { useVisibilityAnalytics } from "@/components/dashboard/visibility/use-visibility-analytics";
import { useStore } from "@/contexts/store-context";
import { withVisitSource } from "@/lib/visibility/util.visit-source";

const COPIED_FEEDBACK_MS = 1800;
const QR_EXPORT_SIZE = 480;
const QR_EXPORT_PADDING = 48;

interface ShareModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  storeUrl: string;
  storeName: string;
}

/** "Maison Pointure" → "maison-pointure", for the QR code file name. */
const toFileSlug = (name: string) =>
  name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "boutique";

/** Copies text, and says for a moment that it did. */
const useCopied = () => {
  const [copied, setCopied] = useState(false);
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), COPIED_FEEDBACK_MS);
      return true;
    } catch {
      // Clipboard refused (permissions, old browser): the text stays selectable.
      return false;
    }
  };
  return { copied, copy };
};

/** The guide's other two ideas ("Se faire connaître"), opened at their step. */
const GUIDE_STEPS = [
  { key: "qr_poster", label: "posterShort", icon: QrCode },
  { key: "google_business", label: "googleMapsShort", icon: MapPin },
] as const;

/**
 * Everything to send the store out, in one view: the address with its copy
 * button, a message the owner can adjust before it leaves, the channels that
 * send that message, and the QR code — always there, ready to print for the
 * counter or a flyer. On a phone the system share sheet comes first.
 *
 * Every link it sends carries its channel (`?via=`), so the visits it brings
 * are counted on the "Se faire connaître" page, whose guide it links to.
 */
export function ShareModal({ open, onOpenChange, storeUrl, storeName }: ShareModalProps) {
  const t = useTranslations("dashboard.home.share");
  const tShare = useTranslations("dashboard.visibility.share");
  const { storeId } = useStore();
  const analytics = useVisibilityAnalytics(storeId);
  const qrUrl = withVisitSource(storeUrl, "qr");
  // The code as a PNG, drawn in the browser by qr-code-styling (as the poster's).
  const [qrImage, setQrImage] = useState<string | null>(null);
  const link = useCopied();
  const text = useCopied();
  const [message, setMessage] = useState(() => tShare("messageStore", { storeName, url: storeUrl }));
  // The system sheet exists on phones (and a few desktops): only offered there.
  const [canNativeShare, setCanNativeShare] = useState(false);

  useEffect(() => {
    // Touch devices only: on a desktop the channels below already cover it,
    // and a second "share" entry there only blurs the choice.
    setCanNativeShare(
      typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches,
    );
  }, []);

  // A fresh, untouched message each time the sheet opens.
  useEffect(() => {
    if (open) setMessage(tShare("messageStore", { storeName, url: storeUrl }));
  }, [open, storeUrl, storeName, tShare]);

  /** The message as it leaves on a channel: its link marked with that channel. */
  const messageVia = (source: VisitSource) =>
    message.replaceAll(storeUrl, withVisitSource(storeUrl, source));

  const openExternal = (source: VisitSource, href: string) => {
    analytics.shareUsed("storefront_card", source, "store");
    window.open(href, "_blank", "noopener,noreferrer");
  };

  const copyVia = async (copier: ReturnType<typeof useCopied>, text: string) => {
    if (await copier.copy(text)) analytics.shareUsed("storefront_card", "copy", "store");
  };

  const channels = [
    {
      key: "whatsapp",
      label: "WhatsApp",
      icon: MessageCircle,
      onClick: () =>
        openExternal(
          "whatsapp",
          `https://wa.me/?text=${encodeURIComponent(messageVia("whatsapp"))}`,
        ),
    },
    {
      key: "email",
      label: tShare("email"),
      icon: Mail,
      onClick: () =>
        openExternal(
          "email",
          `mailto:?subject=${encodeURIComponent(tShare("emailSubject", { storeName }))}&body=${encodeURIComponent(messageVia("email"))}`,
        ),
    },
    {
      key: "sms",
      label: "SMS",
      icon: Smartphone,
      onClick: () => openExternal("sms", `sms:?body=${encodeURIComponent(messageVia("sms"))}`),
    },
    {
      key: "facebook",
      label: "Facebook",
      icon: Facebook,
      onClick: () =>
        openExternal(
          "facebook",
          `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(withVisitSource(storeUrl, "facebook"))}`,
        ),
    },
  ];

  const handleNativeShare = async () => {
    try {
      await navigator.share({ title: storeName, text: message, url: storeUrl });
    } catch {
      // Dismissed by the user: nothing to do.
    }
  };

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    let objectUrl: string | null = null;
    const draw = async () => {
      // The library touches `window` when it loads: only in the browser.
      const { default: QRCodeStyling } = await import("qr-code-styling");
      const qr = new QRCodeStyling({
        type: "canvas",
        width: QR_EXPORT_SIZE,
        height: QR_EXPORT_SIZE,
        margin: 0,
        data: qrUrl,
        qrOptions: { errorCorrectionLevel: "H" },
        dotsOptions: { color: "#000000" },
        backgroundOptions: { color: "#ffffff" },
      });
      const blob = await qr.getRawData("png");
      if (!(blob instanceof Blob)) throw new Error("qr-code-styling returned no PNG");
      return URL.createObjectURL(blob);
    };
    draw()
      .then((url) => {
        if (cancelled) {
          URL.revokeObjectURL(url);
          return;
        }
        objectUrl = url;
        setQrImage(url);
      })
      .catch((error: unknown) => {
        log.warn({ action: "share_modal_qr_failed", error: String(error) });
        if (!cancelled) setQrImage(null);
      });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [open, qrUrl]);

  const handleDownloadQR = () => {
    if (!qrImage) return;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    const image = new Image();
    canvas.width = QR_EXPORT_SIZE + QR_EXPORT_PADDING * 2;
    canvas.height = QR_EXPORT_SIZE + QR_EXPORT_PADDING * 2;
    image.onload = () => {
      if (!ctx) return;
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, QR_EXPORT_PADDING, QR_EXPORT_PADDING, QR_EXPORT_SIZE, QR_EXPORT_SIZE);
      const anchor = document.createElement("a");
      anchor.download = `qr-code-${toFileSlug(storeName)}.png`;
      anchor.href = canvas.toDataURL("image/png");
      anchor.click();
    };
    image.src = qrImage;
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="sm:max-w-2xl">
        <DialogHeader sky="blue">
          <DialogIcon tone="primary">
            <Share2 />
          </DialogIcon>
          <DialogTitle>{tShare("title")}</DialogTitle>
          <DialogDescription>{tShare("description")}</DialogDescription>
        </DialogHeader>

        <DialogPanel>
          <div className="grid gap-6 sm:grid-cols-[minmax(0,1fr)_13rem]">
            <div className="flex min-w-0 flex-col gap-5">
              {/* The address, copied in one click. */}
              <div className="bg-muted/40 flex items-center gap-2 rounded-xl border p-1.5 ps-3">
                <span className="min-w-0 flex-1 truncate font-mono text-sm">{storeUrl}</span>
                <Button
                  size="sm"
                  variant={link.copied ? "outline" : "default"}
                  onClick={() => copyVia(link, withVisitSource(storeUrl, "copy"))}
                >
                  {link.copied ? <Check className="text-success" /> : <Copy />}
                  {link.copied ? tShare("copied") : t("copyShort")}
                </Button>
              </div>

              {/* The channels, as the apps people know show them: round icons,
                  their name underneath, the prepared message sent as is. */}
              <div className="flex flex-col gap-2">
                <p className="text-sm font-semibold">{t("sendVia")}</p>
                <div className="flex flex-wrap gap-x-2 gap-y-3">
                  {[
                    ...(canNativeShare
                      ? [
                          {
                            key: "native",
                            label: t("nativeShareShort"),
                            icon: Share2,
                            onClick: handleNativeShare,
                          },
                        ]
                      : []),
                    ...channels,
                    {
                      key: "copy-message",
                      label: text.copied ? t("messageCopied") : tShare("copyMessage"),
                      icon: text.copied ? Check : Copy,
                      onClick: () => copyVia(text, messageVia("copy")),
                    },
                  ].map((channel) => (
                    <button
                      key={channel.key}
                      type="button"
                      onClick={channel.onClick}
                      className="group focus-visible:ring-ring flex w-18 flex-col items-center gap-1.5 rounded-xl py-1 text-center focus-visible:ring-2 focus-visible:outline-none"
                    >
                      <span className="bg-muted text-foreground group-hover:bg-accent group-hover:text-primary-ink flex size-11 items-center justify-center rounded-full transition-colors duration-150">
                        <channel.icon className="size-5" />
                      </span>
                      <span className="text-muted-foreground group-hover:text-foreground text-xs leading-tight font-medium">
                        {channel.label}
                      </span>
                    </button>
                  ))}
                  {/* The guide's two other ideas, side by side with the channels:
                      each opens its step in "Se faire connaître". */}
                  {GUIDE_STEPS.map((step) => (
                    <Link
                      key={step.key}
                      href={`/dashboard/visibility?step=${step.key}`}
                      onClick={() => onOpenChange(false)}
                      className="group focus-visible:ring-ring flex w-18 flex-col items-center gap-1.5 rounded-xl py-1 text-center focus-visible:ring-2 focus-visible:outline-none"
                    >
                      <span className="bg-muted text-foreground group-hover:bg-accent group-hover:text-primary-ink flex size-11 items-center justify-center rounded-full transition-colors duration-150">
                        <step.icon className="size-5" />
                      </span>
                      <span className="text-muted-foreground group-hover:text-foreground text-xs leading-tight font-medium">
                        {t(step.label)}
                      </span>
                    </Link>
                  ))}
                </div>
              </div>

              {/* The message, ready as is; whoever wants to adjust it can. */}
              <details className="group/msg rounded-xl border">
                <summary className="text-muted-foreground hover:text-foreground flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 text-sm font-medium [&::-webkit-details-marker]:hidden">
                  <ChevronRight className="size-4 transition-transform duration-150 group-open/msg:rotate-90" />
                  {t("customizeMessage")}
                </summary>
                <div className="flex flex-col gap-1.5 px-3 pb-3">
                  <Label htmlFor="share-store-message" className="sr-only">
                    {t("messageLabel")}
                  </Label>
                  <Textarea
                    id="share-store-message"
                    value={message}
                    onChange={(event) => setMessage(event.target.value)}
                    rows={3}
                    className="text-sm [&_textarea]:resize-none"
                  />
                  <p className="text-muted-foreground text-xs">{t("messageHint")}</p>
                </div>
              </details>
            </div>

            {/* The QR code, always in view: for the counter, a flyer, the window. */}
            <div className="bg-muted/40 flex flex-col items-center gap-3 rounded-xl border p-4 text-center">
              <div className="rounded-xl bg-white p-3 shadow-sm ring-1 ring-black/5">
                {qrImage ? (
                  // eslint-disable-next-line @next/next/no-img-element -- a local blob URL
                  <img src={qrImage} alt="" width={148} height={148} className="size-37" />
                ) : (
                  <div className="size-37" />
                )}
              </div>
              <p className="text-muted-foreground text-xs text-balance">{t("qrHint")}</p>
              <Button
                size="sm"
                variant="outline"
                onClick={handleDownloadQR}
                disabled={!qrImage}
                className="w-full"
              >
                <Download />
                {t("downloadPng")}
              </Button>
            </div>
          </div>

        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}
