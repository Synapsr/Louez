"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";

import { Button } from "@louez/ui/components/button";
import { Popover, PopoverPopup, PopoverTrigger } from "@louez/ui/components/popover";
import { useCopyToClipboard } from "@louez/ui/hooks/use-copy-to-clipboard";
import { cn } from "@louez/utils";
import { ArrowUpRightIcon, CheckIcon, CopyIcon, PhoneCallIcon } from "@louez/ui/icons";

export const StorePhoneContact = ({
  phone,
  sms = true,
  iconClassName,
  autoFocus = true,
}: {
  phone: string;
  /** Whether the popover also offers an SMS to each number. */
  sms?: boolean;
  /** Overrides the icon disc background when the surrounding surface is already muted. */
  iconClassName?: string;
  autoFocus?: boolean;
}) => {
  const t = useTranslations("storefront.home");
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "error">("idle");
  // The status stays until the popover opens again, so only `copy` is used.
  const { copy } = useCopyToClipboard();
  const numbers = [
    ...new Set(
      phone
        .split(/[/;,]+/)
        .map((number) => number.trim())
        .filter(Boolean),
    ),
  ];
  const providers = numbers.flatMap((number) => {
    const recipient = number.replace(/[^+\d]/g, "");
    const call = {
      name: numbers.length > 1 ? `${t("phoneContact.call")} · ${number}` : t("phoneContact.call"),
      href: `tel:${recipient}`,
    };
    if (!sms) return [call];
    return [
      call,
      {
        name: numbers.length > 1 ? `${t("phoneContact.sms")} · ${number}` : t("phoneContact.sms"),
        href: `sms:${recipient}`,
      },
    ];
  });

  return (
    <Popover onOpenChange={() => setCopyStatus("idle")}>
      <PopoverTrigger className="group flex min-h-11 w-full cursor-pointer items-start gap-l corner-xl px-l py-m transition-colors hover:bg-muted/40 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <span
          aria-hidden
          className={cn(
            "flex size-11 shrink-0 items-center justify-center",
            "corner-full",
            "bg-muted text-muted-foreground",
            iconClassName,
          )}
        >
          <PhoneCallIcon className="size-5" />
        </span>
        <span className="flex min-w-0 flex-col gap-xxs">
          <span className="text-body-s text-foreground/60">{t("phone")}</span>
          <span className="break-all text-body-m font-medium sm:text-body-l">{phone}</span>
        </span>
        <ArrowUpRightIcon
          aria-hidden
          className={cn(
            "size-4 shrink-0",
            "mt-xl ml-auto",
            "text-muted-foreground transition-opacity",
            "sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-visible:opacity-100 sm:group-aria-expanded:opacity-100",
          )}
        />
      </PopoverTrigger>
      <PopoverPopup
        initialFocus={autoFocus ? undefined : false}
        finalFocus={autoFocus ? undefined : false}
        aria-label={t("phone")}
        align="start"
        sideOffset={8}
        className="w-72 max-w-full corner-xl shadow-raised"
      >
        <div className="grid gap-xxs">
          {providers.map(({ name, href }) => (
            <a
              key={name}
              href={href}
              className={cn(
                "flex min-h-11 items-center justify-between gap-l",
                "corner-l px-l",
                "text-body-m",
                "outline-none transition-colors",
                "hover:bg-muted focus-visible:bg-muted",
              )}
            >
              {name}
              <ArrowUpRightIcon aria-hidden className="size-4 text-muted-foreground" />
            </a>
          ))}
          <div className="mt-xs edge-t-s pt-xs">
            <Button
              variant="ghost"
              className="min-h-11 w-full justify-start gap-l corner-l px-l text-body-m"
              onClick={async () => {
                setCopyStatus((await copy(phone)) ? "copied" : "error");
              }}
            >
              {copyStatus === "copied" ? (
                <CheckIcon aria-hidden className="size-4" />
              ) : (
                <CopyIcon aria-hidden className="size-4" />
              )}
              {t(copyStatus === "copied" ? "phoneContact.copySuccess" : "phoneContact.copy")}
            </Button>
            <p role="status" className="px-l text-body-s text-muted-foreground">
              {copyStatus === "error"
                ? t("phoneContact.copyError")
                : copyStatus === "copied"
                  ? t("phoneContact.copySuccess")
                  : ""}
            </p>
          </div>
        </div>
      </PopoverPopup>
    </Popover>
  );
};
