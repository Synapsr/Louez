import { MessageCircleIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { MailIcon, MapPinIcon, PhoneCallIcon } from "@louez/ui/icons";
import { cn } from "@louez/utils";

import { resolveStoreContactChannels } from "@/lib/storefront/util.store-contact";

import type { OnlineStoreDevice } from "../online-store.constants";
import { type OnlineStoreContactValues, getContrastColor } from "../util.online-store-form";
import { SketchBar } from "./sketch-bar";
import { SketchContactRow } from "./sketch-contact-row";
import type { SketchPalette } from "./sketch-palette";

interface SketchContactPageProps {
  palette: SketchPalette;
  device: OnlineStoreDevice;
  name: string;
  contact: OnlineStoreContactValues;
  primaryColor: string;
}

const ICONS = {
  phone: PhoneCallIcon,
  whatsapp: MessageCircleIcon,
  email: MailIcon,
} as const;

const HOURS_ROWS = [0, 1, 2, 3] as const;

/**
 * The contact page at its real sizes, redrawn from the form: the channels
 * that would really show (a toggled channel with no store field stays out,
 * as on the page), the form with its fields, the big action of a
 * single-channel page, the hours and the map.
 */
export const SketchContactPage = ({
  palette: p,
  device,
  name,
  contact,
  primaryColor,
}: SketchContactPageProps) => {
  const t = useTranslations("storefront.footer");
  const phone = device === "phone";
  const onPrimary = getContrastColor(primaryColor) === "white" ? "#ffffff" : "#09090b";
  const channels = resolveStoreContactChannels({
    email: contact.email,
    phone: contact.phone,
    settings: {
      reservationMode: "payment",
      advanceNoticeMinutes: 0,
      contact: {
        ...contact.channels,
        whatsappNumber: contact.channels.whatsappNumber || null,
        formRecipientEmail: contact.channels.formRecipientEmail || null,
        intro: contact.channels.intro || null,
      },
    },
  });
  const address = contact.address.trim();
  const intro = contact.channels.intro.trim();
  const gutter = phone
    ? "px-xl py-[calc(var(--space-xxl)*4/3)]"
    : "px-[calc(var(--space-xxl)*4/3)] py-[calc(var(--space-xxl)*2)]";

  const header = (
    <div className="flex flex-col gap-l">
      <SketchBar className={cn("h-3 w-16", p.inkSoft)} />
      <h1 className={cn("font-heavy", phone ? "text-body-xxl" : "text-display-xs", p.text)}>
        {t("contact")} · {name}
      </h1>
      {intro ? (
        <p className={cn("max-w-prose text-body-l", p.textSoft)}>{intro}</p>
      ) : (
        <SketchBar className={cn("h-3.5 w-2/3 max-w-md", p.inkSoft)} />
      )}
    </div>
  );

  const rows = (
    <div className="flex flex-col gap-xl">
      {address ? <SketchContactRow palette={p} icon={MapPinIcon} text={address} /> : null}
      {channels.phone ? (
        <SketchContactRow
          palette={p}
          icon={PhoneCallIcon}
          text={channels.phone}
          note={channels.sms ? "SMS" : null}
        />
      ) : null}
      {channels.whatsapp ? (
        <SketchContactRow palette={p} icon={MessageCircleIcon} text="WhatsApp" />
      ) : null}
      {channels.email ? (
        <SketchContactRow palette={p} icon={MailIcon} text={channels.email} />
      ) : null}
    </div>
  );

  const field = (className?: string) => (
    <div className={cn("h-11 corner-m edge-s", p.line, className)} />
  );

  const form = channels.form ? (
    <div className={cn("flex flex-col gap-xl corner-xl edge-s p-xxl", p.line, p.surface)}>
      <SketchBar className={cn("h-4 w-40", p.ink)} />
      <div className={cn("grid gap-xl", phone ? "grid-cols-1" : "grid-cols-2")}>
        {field()}
        {field()}
      </div>
      {field()}
      {channels.form.phoneField === "hidden"
        ? null
        : field(channels.form.phoneField === "required" ? undefined : "border-dashed")}
      <div className={cn("h-32 corner-m edge-s", p.line)} />
      <div
        className={cn(
          "flex h-11 w-44 items-center justify-center",
          "corner-m",
          "transition-colors duration-300",
        )}
        style={{ backgroundColor: primaryColor, color: onPrimary }}
      >
        <SketchBar className="h-3 w-24 bg-current opacity-80" />
      </div>
    </div>
  ) : null;

  const hours = (
    <div className={cn("flex flex-col gap-l corner-xl edge-s p-xxl", p.line, p.surface)}>
      <SketchBar className={cn("h-3.5 w-24", p.ink)} />
      <div className="flex flex-col gap-m">
        {HOURS_ROWS.map((row) => (
          <div key={row} className="flex justify-between gap-xl">
            <SketchBar className={cn("h-3 w-20", p.inkSoft)} />
            <SketchBar className={cn("h-3 w-28", p.inkSoft)} />
          </div>
        ))}
      </div>
    </div>
  );

  const map = address ? (
    <div
      className={cn(
        "flex h-64 items-center justify-center corner-xl transition-colors duration-300",
        p.fillSoft,
      )}
    >
      <MapPinIcon className="size-10" style={{ color: primaryColor }} />
    </div>
  ) : null;

  const aside = (direction: "row" | "column") => (
    <div
      className={cn(
        direction === "row" && !phone ? "grid grid-cols-2 gap-xxl" : "flex flex-col gap-xxl",
      )}
    >
      {hours}
      {map}
    </div>
  );

  if (channels.layout === "single" && channels.primary) {
    const Icon = ICONS[channels.primary.kind];
    return (
      <div
        className={cn(
          "mx-auto flex w-full max-w-5xl flex-col gap-[calc(var(--space-xxl)*5/3)]",
          gutter,
        )}
        data-slot="sketch-contact"
      >
        <div
          className={cn(
            "mx-auto flex w-full flex-col gap-[calc(var(--space-xxl)*4/3)]",
            phone ? "" : "max-w-xl",
          )}
        >
          {header}
          <div
            className={cn(
              "flex flex-col items-center gap-l",
              "corner-xl px-xxl py-[calc(var(--space-xxl)*4/3)]",
              "text-center",
              "transition-colors duration-300",
              p.fillSoft,
            )}
          >
            <span
              className={cn("flex size-14 items-center justify-center corner-full", p.surface)}
              style={{ color: primaryColor }}
            >
              <Icon className="size-6" />
            </span>
            <SketchBar className={cn("h-5 w-40", p.ink)} />
            {channels.primary.kind === "whatsapp" ? null : (
              <p className={cn("text-body-l", p.textSoft)}>{channels.primary.value}</p>
            )}
            <div
              className={cn(
                "flex h-11 w-48 items-center justify-center",
                "mt-xs corner-m",
                "transition-colors duration-300",
              )}
              style={{ backgroundColor: primaryColor, color: onPrimary }}
            >
              <SketchBar className="h-3 w-24 bg-current opacity-80" />
            </div>
          </div>
          {form}
        </div>
        {aside("row")}
      </div>
    );
  }

  if (channels.layout === "message" && channels.form) {
    return (
      <div
        className={cn(
          "mx-auto flex w-full max-w-5xl flex-col gap-[calc(var(--space-xxl)*5/3)]",
          gutter,
        )}
        data-slot="sketch-contact"
      >
        <div
          className={cn(
            "mx-auto flex w-full flex-col gap-[calc(var(--space-xxl)*4/3)]",
            phone ? "" : "max-w-xl",
          )}
        >
          {header}
          {form}
          {channels.email ? (
            <p className={cn("flex items-center gap-m text-body-m", p.textSoft)}>
              <SketchBar className={cn("h-3 w-32", p.inkSoft)} />
              <span className={cn("underline underline-offset-4", p.text)}>{channels.email}</span>
            </p>
          ) : null}
        </div>
        {aside("row")}
      </div>
    );
  }

  return (
    <div
      className={cn(
        "mx-auto flex w-full max-w-5xl flex-col gap-[calc(var(--space-xxl)*4/3)]",
        gutter,
      )}
      data-slot="sketch-contact"
    >
      {header}
      <div
        className={cn(
          "grid gap-[calc(var(--space-xxl)*4/3)]",
          form && !phone
            ? "grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-[calc(var(--space-xxl)*2)]"
            : "grid-cols-1",
        )}
      >
        <div className="flex flex-col gap-[calc(var(--space-xxl)*4/3)]">
          {rows}
          {aside("column")}
        </div>
        {form}
      </div>
    </div>
  );
};
