"use client";

import { Copy, Inbox, Mail, Send } from "lucide-react";
import type { ReactNode } from "react";

import { useTranslations } from "next-intl";

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
  toastManager,
} from "@louez/ui";
import { useCopyToClipboard } from "@louez/ui/hooks/use-copy-to-clipboard";
import { cn } from "@louez/utils";

import { isPlaceholderCustomerEmail } from "@/components/dashboard/util.advisor-conversation";

interface EmailContactPopoverProps {
  email: string;
  className?: string;
  disabled?: boolean;
  /** The trigger's own content (a row with an icon, say). Given, the trigger
   *  takes only `className`, not the inline link's look. */
  children?: ReactNode;
  onOpenChange?: (open: boolean) => void;
}

export const EmailContactPopover = ({
  email,
  className,
  disabled = false,
  children,
  onOpenChange,
}: EmailContactPopoverProps) => {
  const t = useTranslations("dashboard.emailContact");
  const tReservations = useTranslations("dashboard.reservations");
  const { copy } = useCopyToClipboard({
    onCopy: () => toastManager.add({ title: t("copySuccess"), type: "success" }),
    onError: () => toastManager.add({ title: t("copyError"), type: "error" }),
  });

  // Customers created by the voice agent carry a technical address nobody reads.
  if (isPlaceholderCustomerEmail(email)) {
    return (
      <span className={cn("text-body-m text-muted-foreground", className)}>
        {tReservations("emailNotProvided")}
      </span>
    );
  }

  const encodedEmail = encodeURIComponent(email);

  const handleCopyEmail = () => {
    void copy(email);
  };

  const actions = [
    {
      key: "default",
      href: `mailto:${email}`,
      icon: Mail,
      label: t("default"),
      tooltip: t("defaultTooltip"),
    },
    {
      key: "gmail",
      href: `https://mail.google.com/mail/?view=cm&fs=1&to=${encodedEmail}`,
      icon: Send,
      label: t("gmail"),
      tooltip: t("gmailTooltip"),
    },
    {
      key: "outlook",
      href: `https://outlook.office.com/mail/deeplink/compose?to=${encodedEmail}`,
      icon: Inbox,
      label: t("outlook"),
      tooltip: t("outlookTooltip"),
    },
  ];

  return (
    <Popover onOpenChange={onOpenChange}>
      <PopoverTrigger
        disabled={disabled}
        className={
          children
            ? className
            : cn(
                "text-body-m underline-offset-4",
                "cursor-pointer text-muted-foreground",
                "hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                className,
              )
        }
      >
        {children ?? email}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-xs *:p-zero">
        <TooltipProvider>
          <div className="grid gap-xs">
            {actions.map((action) => {
              const Icon = action.icon;
              const isExternal = action.key !== "default";

              return (
                <Tooltip key={action.key}>
                  <TooltipTrigger
                    className={cn(
                      "flex h-9 items-center gap-m",
                      "corner-s px-m",
                      "text-body-m",
                      "outline-none",
                      "hover:bg-accent focus-visible:bg-accent",
                    )}
                    render={
                      <a
                        href={action.href}
                        target={isExternal ? "_blank" : undefined}
                        rel={isExternal ? "noreferrer" : undefined}
                      />
                    }
                  >
                    <Icon className="h-4 w-4 text-muted-foreground" />
                    <span>{action.label}</span>
                  </TooltipTrigger>
                  <TooltipContent side="right" className="max-w-64">
                    {action.tooltip}
                  </TooltipContent>
                </Tooltip>
              );
            })}
            <Tooltip>
              <TooltipTrigger
                className={cn(
                  "flex h-9 w-full items-center gap-m",
                  "corner-s px-m",
                  "text-left text-body-m",
                  "outline-none",
                  "hover:bg-accent focus-visible:bg-accent",
                )}
                render={<button type="button" onClick={handleCopyEmail} />}
              >
                <Copy className="h-4 w-4 text-muted-foreground" />
                <span>{t("copy")}</span>
              </TooltipTrigger>
              <TooltipContent side="right" className="max-w-64">
                {t("copyTooltip")}
              </TooltipContent>
            </Tooltip>
          </div>
        </TooltipProvider>
      </PopoverContent>
    </Popover>
  );
};
