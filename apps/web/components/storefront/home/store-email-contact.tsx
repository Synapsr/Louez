"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";

import { Button } from "@louez/ui/components/button";
import { Popover, PopoverPopup, PopoverTrigger } from "@louez/ui/components/popover";
import { useCopyToClipboard } from "@louez/ui/hooks/use-copy-to-clipboard";
import { cn } from "@louez/utils";
import { ArrowUpRightIcon, CheckIcon, CopyIcon, MailIcon } from "@louez/ui/icons";

export const StoreEmailContact = ({
  email,
  iconClassName,
  autoFocus = true,
}: {
  email: string;
  /** Overrides the icon disc background when the surrounding surface is already muted. */
  iconClassName?: string;
  autoFocus?: boolean;
}) => {
  const t = useTranslations("storefront.home");
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "error">("idle");
  // The status stays until the popover opens again, so only `copy` is used.
  const { copy } = useCopyToClipboard();
  const recipient = encodeURIComponent(email);
  const providers = [
    { name: "Gmail", href: `https://mail.google.com/mail/?view=cm&fs=1&to=${recipient}` },
    {
      name: "Outlook.com",
      href: `https://outlook.live.com/mail/0/deeplink/compose?to=${recipient}`,
    },
    {
      name: "Microsoft 365",
      href: `https://outlook.office.com/mail/deeplink/compose?to=${recipient}`,
    },
    { name: "Yahoo Mail", href: `https://compose.mail.yahoo.com/?to=${recipient}` },
  ];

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
          <MailIcon className="size-5" />
        </span>
        <span className="flex min-w-0 flex-col gap-xxs">
          <span className="text-body-s text-foreground/60">{t("email")}</span>
          <span className="break-all text-body-m font-medium sm:text-body-l">{email}</span>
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
        aria-label={t("email")}
        align="start"
        sideOffset={8}
        className="w-72 max-w-full corner-xl shadow-raised"
      >
        <div className="grid gap-xxs">
          {providers.map(({ name, href }) => (
            <a
              key={name}
              href={href}
              target="_blank"
              rel="noopener noreferrer"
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
          <a
            href={`mailto:${email}`}
            className={cn(
              "flex min-h-11 items-center gap-l",
              "corner-l px-l",
              "text-body-m",
              "outline-none transition-colors",
              "hover:bg-muted focus-visible:bg-muted",
            )}
          >
            <MailIcon aria-hidden className="size-4 text-muted-foreground" />
            {t("emailContact.default")}
          </a>
          <div className="mt-xs edge-t-s pt-xs">
            <Button
              variant="ghost"
              className="min-h-11 w-full justify-start gap-l corner-l px-l text-body-m"
              onClick={async () => {
                setCopyStatus((await copy(email)) ? "copied" : "error");
              }}
            >
              {copyStatus === "copied" ? (
                <CheckIcon aria-hidden className="size-4" />
              ) : (
                <CopyIcon aria-hidden className="size-4" />
              )}
              {t(copyStatus === "copied" ? "emailContact.copySuccess" : "emailContact.copy")}
            </Button>
            <p role="status" className="px-l text-body-s text-muted-foreground">
              {copyStatus === "error"
                ? t("emailContact.copyError")
                : copyStatus === "copied"
                  ? t("emailContact.copySuccess")
                  : ""}
            </p>
          </div>
        </div>
      </PopoverPopup>
    </Popover>
  );
};
