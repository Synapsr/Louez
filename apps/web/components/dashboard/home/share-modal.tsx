"use client";

import { type ReactNode, useEffect, useState } from "react";

import Link from "next/link";

import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Mail,
  MapPin,
  MessageCircle,
  Pencil,
  QrCode,
  Share2,
  type LucideIcon,
} from "lucide-react";
import { log } from "evlog/next/client";
import { useTranslations } from "next-intl";

import type { VisitSource } from "@louez/api/contracts/visibility";

import {
  Button,
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  Label,
  Switch,
  Textarea,
  toastManager,
} from "@louez/ui";
import { SegmentedControl, SegmentedControlItem } from "@louez/ui/components/segmented-control";
import { useCopyToClipboard } from "@louez/ui/hooks/use-copy-to-clipboard";
import { cn } from "@louez/utils";

import { usePosterCode } from "@/components/dashboard/visibility/use-poster-code";
import { usePosterLogo } from "@/components/dashboard/visibility/use-poster-logo";
import { useVisibilityAnalytics } from "@/components/dashboard/visibility/use-visibility-analytics";
import { useStore } from "@/contexts/store-context";
import { withVisitSource } from "@/lib/visibility/util.visit-source";
import { hasNativeBridge } from "@/lib/native/bridge";
import { downloadFile, shareLink } from "@/lib/native/capabilities";

const COPIED_FEEDBACK_MS = 1800;
const QR_EXPORT_SIZE = 480;
const QR_EXPORT_PADDING = 48;

interface ShareModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  storeUrl: string;
  storeName: string;
  /** The store's logo, at the centre of its QR code "à votre image". */
  logoUrl?: string | null;
  /** The store's colour, for that code's corners. */
  accentColor?: string | null;
}

/** "Maison Pointure" → "maison-pointure", for the QR code file name. */
const toFileSlug = (name: string) =>
  name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "boutique";

/**
 * Copies text, and says for a moment that it did. A refused clipboard
 * (permissions, old browser) resolves `false`: the text stays selectable.
 */
const useCopied = () => useCopyToClipboard({ timeout: COPIED_FEEDBACK_MS });

/* The brands' own marks, in their colours, so each channel reads at a glance
   (simple-icons paths, CC0). */
const WHATSAPP_PATH =
  "M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z";
const FACEBOOK_PATH =
  "M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a8.68 8.68 0 0 1 1.141.195v3.325a8.623 8.623 0 0 0-.653-.036 26.805 26.805 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.686 1.686 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.386 2.103-.287 1.564h-3.246v8.245C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647Z";

/** A channel's mark: the brand's own, or the plain glyph of what it does, in the app's colour. */
type ChannelMark = { brand: { d: string; color: string } } | { icon: LucideIcon; color?: string };

const Mark = ({ mark }: { mark: ChannelMark }) =>
  "brand" in mark ? (
    <svg aria-hidden viewBox="0 0 24 24" className="size-4.5" style={{ fill: mark.brand.color }}>
      <path d={mark.brand.d} />
    </svg>
  ) : (
    <mark.icon
      aria-hidden
      className="size-4.5"
      style={mark.color ? { color: mark.color } : undefined}
    />
  );

/** A line of the list: the channel's mark on its white key, its name, a line under it, an end. */
const ROW_CLASS =
  "group hover:bg-muted focus-visible:bg-muted aria-expanded:bg-muted flex w-full items-center gap-l corner-l p-s text-start outline-none transition-colors duration-150";

const RowFace = ({
  mark,
  label,
  hint,
  end,
}: {
  mark: ChannelMark;
  label: ReactNode;
  hint?: ReactNode;
  end: ReactNode;
}) => (
  <>
    <span className="bg-card shadow-hairline flex size-9 shrink-0 items-center justify-center corner-m">
      <Mark mark={mark} />
    </span>
    <span className="flex min-w-0 flex-1 flex-col">
      <span className="text-body-m font-medium">{label}</span>
      {hint && <span className="text-muted-foreground truncate text-body-s">{hint}</span>}
    </span>
    <span className="text-muted-foreground/70 group-hover:text-muted-foreground shrink-0">
      {end}
    </span>
  </>
);

type View = "list" | "qr" | "message";
type QrStyle = "simple" | "brand";

/**
 * Everything to send the store out, in one plain dialog: the address with its
 * copy button, then a list of the ways to send it, each with its brand's mark.
 * E-mail and SMS unfold their apps in place, as the contact popovers offer them
 * across the back office, rather than the system's default app straight away.
 * The QR code is a line of the list: it opens a small editor, plain or "à votre
 * image" (rounded dots, the store's colour and logo, as the QR poster), to
 * download, its poster one link away. The message the channels send can be
 * copied as is, or adjusted first. On a phone the system share sheet comes
 * first.
 *
 * Every link it sends carries its channel (`?via=`), so the visits it brings
 * are counted on the "Se faire connaître" page.
 */
export function ShareModal({
  open,
  onOpenChange,
  storeUrl,
  storeName,
  logoUrl,
  accentColor,
}: ShareModalProps) {
  const t = useTranslations("dashboard.home.share");
  const tShare = useTranslations("dashboard.visibility.share");
  const tEmail = useTranslations("dashboard.emailContact");
  const tErrors = useTranslations("errors");
  const { storeId } = useStore();
  const analytics = useVisibilityAnalytics(storeId);
  const qrUrl = withVisitSource(storeUrl, "qr");
  const link = useCopied();
  const text = useCopied();
  const [view, setView] = useState<View>("list");
  const [unfolded, setUnfolded] = useState<"email" | "sms" | null>(null);
  const [message, setMessage] = useState(() =>
    tShare("messageStore", { storeName, url: storeUrl }),
  );
  // The system sheet exists on phones (and a few desktops): only offered there.
  const [canNativeShare, setCanNativeShare] = useState(false);
  const [qrStyle, setQrStyle] = useState<QrStyle>("brand");
  const [withLogo, setWithLogo] = useState(true);
  // The plain code as a PNG, drawn in the browser by qr-code-styling.
  const [plainCode, setPlainCode] = useState<string | null>(null);
  // The code "à votre image": the poster's own drawing (use-poster-code.ts).
  const logo = usePosterLogo(open ? logoUrl : null);
  const brandBitmap = usePosterCode({
    url: qrUrl,
    storeName,
    accentColor,
    logo: open ? logo : undefined,
    centre: withLogo,
  });
  const [brandCode, setBrandCode] = useState<string | null>(null);

  useEffect(() => {
    // Touch devices only: on a desktop the channels below already cover it,
    // and a second "share" entry there only blurs the choice.
    setCanNativeShare(
      // Inside the Louez app the share sheet comes through the app.
      hasNativeBridge() ||
        (typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches),
    );
  }, []);

  // A fresh, untouched message and the list each time the sheet opens.
  useEffect(() => {
    if (!open) return;
    setMessage(tShare("messageStore", { storeName, url: storeUrl }));
    setView("list");
    setUnfolded(null);
  }, [open, storeUrl, storeName, tShare]);

  /** The message as it leaves on a channel: its link marked with that channel. */
  const messageVia = (source: VisitSource) =>
    message.replaceAll(storeUrl, withVisitSource(storeUrl, source));

  const openExternal = (source: VisitSource, href: string) => {
    analytics.shareUsed("storefront_card", source, "store");
    window.open(href, "_blank", "noopener,noreferrer");
  };

  const copyVia = async (copier: ReturnType<typeof useCopied>, value: string) => {
    if (await copier.copy(value)) analytics.shareUsed("storefront_card", "copy", "store");
  };

  const handleNativeShare = async () => {
    // The app's share sheet inside the Louez app, the browser's elsewhere;
    // dismissed by the user: nothing to do.
    await shareLink({ title: storeName, text: message, url: storeUrl });
  };

  // The plain code, drawn when the sheet opens.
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
        setPlainCode(url);
      })
      .catch((error: unknown) => {
        log.warn({ action: "share_modal_qr_failed", error: String(error) });
        if (!cancelled) setPlainCode(null);
      });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [open, qrUrl]);

  // The branded code as an image the preview and the download can both use.
  useEffect(() => {
    if (!brandBitmap) {
      setBrandCode(null);
      return;
    }
    const canvas = document.createElement("canvas");
    canvas.width = brandBitmap.width;
    canvas.height = brandBitmap.height;
    canvas.getContext("2d")?.drawImage(brandBitmap, 0, 0);
    setBrandCode(canvas.toDataURL("image/png"));
  }, [brandBitmap]);

  const code = qrStyle === "brand" ? brandCode : plainCode;

  const handleDownloadQR = () => {
    if (!code) return;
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
      canvas.toBlob((blob) => {
        if (!blob) return;
        // A download in a browser, the phone's share sheet inside the Louez app.
        downloadFile(blob, `qr-code-${toFileSlug(storeName)}.png`).catch((error: unknown) => {
          log.warn({ action: "share_modal_qr_download_failed", error: String(error) });
          toastManager.add({ title: tErrors("generic"), type: "error" });
        });
      }, "image/png");
    };
    image.src = code;
  };

  const emailSubject = encodeURIComponent(tShare("emailSubject", { storeName }));
  const emailBody = encodeURIComponent(messageVia("email"));

  /** The apps a channel unfolds, as chips under its line. */
  const apps: Record<
    "email" | "sms",
    Array<{ key: string; label: string; onClick: () => void }>
  > = {
    email: [
      {
        key: "default",
        label: tEmail("default"),
        onClick: () => openExternal("email", `mailto:?subject=${emailSubject}&body=${emailBody}`),
      },
      {
        key: "gmail",
        label: "Gmail",
        onClick: () =>
          openExternal(
            "email",
            `https://mail.google.com/mail/?view=cm&fs=1&su=${emailSubject}&body=${emailBody}`,
          ),
      },
      {
        key: "outlook",
        label: "Outlook",
        onClick: () =>
          openExternal(
            "email",
            `https://outlook.office.com/mail/deeplink/compose?subject=${emailSubject}&body=${emailBody}`,
          ),
      },
    ],
    sms: [
      {
        key: "app",
        label: t("smsApp"),
        onClick: () => openExternal("sms", `sms:?body=${encodeURIComponent(messageVia("sms"))}`),
      },
      {
        key: "copy",
        label: text.copied ? t("messageCopied") : tShare("copyMessage"),
        onClick: () => void copyVia(text, messageVia("sms")),
      },
    ],
  };

  const arrow = <ChevronRight className="size-4" />;

  const unfoldingRow = (key: "email" | "sms", mark: ChannelMark, label: string) => {
    const isOpen = unfolded === key;
    return (
      <li key={key}>
        <button
          type="button"
          aria-expanded={isOpen}
          onClick={() => setUnfolded(isOpen ? null : key)}
          className={ROW_CLASS}
        >
          <RowFace
            mark={mark}
            label={label}
            end={
              <ChevronDown
                className={cn("size-4 transition-transform duration-150", isOpen && "rotate-180")}
              />
            }
          />
        </button>
        {isOpen && (
          <div className="flex flex-wrap gap-s pt-xs pb-s ps-[calc(var(--space-s)+2.25rem+var(--space-l))]">
            {apps[key].map((app) => (
              <Button key={app.key} size="sm" variant="outline" onClick={app.onClick}>
                {app.label}
              </Button>
            ))}
          </div>
        )}
      </li>
    );
  };

  const back = (
    <button
      type="button"
      onClick={() => setView("list")}
      className="text-muted-foreground hover:text-foreground -ms-xs inline-flex w-fit items-center gap-xxs text-body-s font-medium"
    >
      <ChevronLeft className="size-4" />
      {t("back")}
    </button>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="sm:max-w-md">
        {view === "list" && (
          <>
            <DialogHeader>
              <DialogTitle>{tShare("title")}</DialogTitle>
              <DialogDescription>{tShare("description")}</DialogDescription>
            </DialogHeader>
            <DialogPanel>
              <div className="flex flex-col gap-l">
                {/* The address, copied in one click. */}
                <div className="bg-muted flex items-center gap-m corner-full py-xs ps-l pe-xs">
                  <span className="min-w-0 flex-1 truncate text-body-m">
                    {storeUrl.replace(/^https?:\/\//, "").replace(/\/$/, "")}
                  </span>
                  <Button
                    size="sm"
                    variant={link.copied ? "outline" : "default"}
                    onClick={() => copyVia(link, withVisitSource(storeUrl, "copy"))}
                  >
                    {link.copied && <Check className="text-success" />}
                    {link.copied ? tShare("copied") : t("copyLink")}
                  </Button>
                </div>

                <ul className="flex flex-col">
                  {canNativeShare && (
                    <li>
                      <button type="button" onClick={handleNativeShare} className={ROW_CLASS}>
                        <RowFace
                          mark={{ icon: Share2 }}
                          label={t("nativeShareShort")}
                          end={arrow}
                        />
                      </button>
                    </li>
                  )}
                  <li>
                    <button
                      type="button"
                      onClick={() =>
                        openExternal(
                          "whatsapp",
                          `https://wa.me/?text=${encodeURIComponent(messageVia("whatsapp"))}`,
                        )
                      }
                      className={ROW_CLASS}
                    >
                      <RowFace
                        mark={{ brand: { d: WHATSAPP_PATH, color: "#25D366" } }}
                        label="WhatsApp"
                        end={arrow}
                      />
                    </button>
                  </li>
                  {unfoldingRow("email", { icon: Mail, color: "#1A73E8" }, tShare("email"))}
                  {unfoldingRow("sms", { icon: MessageCircle, color: "#34C759" }, "SMS")}
                  <li>
                    <button
                      type="button"
                      onClick={() =>
                        openExternal(
                          "facebook",
                          `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(withVisitSource(storeUrl, "facebook"))}`,
                        )
                      }
                      className={ROW_CLASS}
                    >
                      <RowFace
                        mark={{ brand: { d: FACEBOOK_PATH, color: "#0866FF" } }}
                        label="Facebook"
                        end={arrow}
                      />
                    </button>
                  </li>
                  <li aria-hidden className="bg-border mx-s my-xs h-px" />
                  <li>
                    <button type="button" onClick={() => setView("qr")} className={ROW_CLASS}>
                      <RowFace
                        mark={{ icon: QrCode }}
                        label={t("qrTitle")}
                        hint={t("qrHint")}
                        end={arrow}
                      />
                    </button>
                  </li>
                  <li>
                    {/* The store on Google Maps: its step in "Se faire connaître". */}
                    <Link
                      href="/dashboard/visibility?step=google_business"
                      onClick={() => onOpenChange(false)}
                      className={ROW_CLASS}
                    >
                      <RowFace
                        mark={{ icon: MapPin, color: "#EA4335" }}
                        label={t("googleMapsShort")}
                        hint={t("googleMapsHint")}
                        end={arrow}
                      />
                    </Link>
                  </li>
                  <li className="flex items-center gap-xs">
                    <button
                      type="button"
                      onClick={() => copyVia(text, messageVia("copy"))}
                      className={cn(ROW_CLASS, "min-w-0 flex-1")}
                    >
                      <RowFace
                        mark={{ icon: text.copied ? Check : Copy }}
                        label={text.copied ? t("messageCopied") : tShare("copyMessage")}
                        hint={`« ${message} »`}
                        end={null}
                      />
                    </button>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      onClick={() => setView("message")}
                      aria-label={t("customizeMessage")}
                      title={t("customizeMessage")}
                      className="text-muted-foreground shrink-0"
                    >
                      <Pencil />
                    </Button>
                  </li>
                </ul>
              </div>
            </DialogPanel>
          </>
        )}

        {view === "qr" && (
          <>
            <DialogHeader>
              {back}
              <DialogTitle>{t("qrTitle")}</DialogTitle>
              <DialogDescription>{t("qrHint")}</DialogDescription>
            </DialogHeader>
            <DialogPanel>
              <div className="flex flex-col gap-l">
                <SegmentedControl
                  value={qrStyle}
                  onValueChange={(next) => setQrStyle(next as QrStyle)}
                  className="w-full *:flex-1"
                >
                  <SegmentedControlItem value="simple">{t("qrStyleSimple")}</SegmentedControlItem>
                  <SegmentedControlItem value="brand">{t("qrStyleBrand")}</SegmentedControlItem>
                </SegmentedControl>
                <div className="bg-card shadow-card mx-auto grid place-items-center corner-xl p-xl">
                  {code ? (
                    // eslint-disable-next-line @next/next/no-img-element -- a local image
                    <img src={code} alt="" width={184} height={184} className="size-46" />
                  ) : (
                    <div className="bg-muted size-46 animate-pulse corner-m" />
                  )}
                </div>
                {qrStyle === "brand" && (
                  <Label className="flex items-center justify-between gap-l text-body-m font-normal">
                    {t("qrLogo")}
                    <Switch checked={withLogo} onCheckedChange={setWithLogo} />
                  </Label>
                )}
                <div className="flex gap-s">
                  <Button className="flex-1" onClick={handleDownloadQR} disabled={!code}>
                    <Download />
                    {t("downloadPng")}
                  </Button>
                  {/* The A4 poster, to print: its step in "Se faire connaître". */}
                  <Button
                    variant="outline"
                    render={<Link href="/dashboard/visibility?step=qr_poster" />}
                    onClick={() => onOpenChange(false)}
                  >
                    {t("posterShort")}
                  </Button>
                </div>
              </div>
            </DialogPanel>
          </>
        )}

        {view === "message" && (
          <>
            <DialogHeader>
              {back}
              <DialogTitle>{t("customizeMessage")}</DialogTitle>
              <DialogDescription>{t("messageHint")}</DialogDescription>
            </DialogHeader>
            <DialogPanel>
              <div className="flex flex-col gap-l">
                <Label htmlFor="share-store-message" className="sr-only">
                  {t("messageLabel")}
                </Label>
                <Textarea
                  id="share-store-message"
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                  rows={4}
                  className="text-body-m [&_textarea]:resize-none"
                />
                <Button className="self-end" onClick={() => setView("list")}>
                  {t("messageDone")}
                </Button>
              </div>
            </DialogPanel>
          </>
        )}
      </DialogPopup>
    </Dialog>
  );
}
