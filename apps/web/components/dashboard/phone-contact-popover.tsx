"use client";

import { Copy, MessageCircle, MessageSquare, Phone } from "lucide-react";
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

import { formatPhoneForDisplay } from "@/lib/sms/phone";

interface PhoneContactPopoverProps {
  phone: string;
  className?: string;
  disabled?: boolean;
}

const normalizeForWhatsApp = (phone: string) => {
  return phone.replace(/[^\d]/g, "");
};

export const PhoneContactPopover = ({
  phone,
  className,
  disabled = false,
}: PhoneContactPopoverProps) => {
  const t = useTranslations("dashboard.phoneContact");
  const whatsappPhone = normalizeForWhatsApp(phone);

  const { copy } = useCopyToClipboard({
    onCopy: () => toastManager.add({ title: t("copySuccess"), type: "success" }),
    onError: () => toastManager.add({ title: t("copyError"), type: "error" }),
  });

  const handleCopyPhone = () => {
    void copy(phone);
  };

  const actions = [
    {
      key: "call",
      href: `tel:${phone}`,
      icon: Phone,
      label: t("call"),
      tooltip: t("callTooltip"),
    },
    ...(whatsappPhone
      ? [
          {
            key: "whatsapp",
            href: `https://wa.me/${whatsappPhone}`,
            icon: MessageCircle,
            label: t("whatsapp"),
            tooltip: t("whatsappTooltip"),
          },
        ]
      : []),
    {
      key: "sms",
      href: `sms:${phone}`,
      icon: MessageSquare,
      label: t("sms"),
      tooltip: t("smsTooltip"),
    },
  ];

  return (
    <Popover>
      <PopoverTrigger
        disabled={disabled}
        className={cn(
          "text-body-m underline-offset-4",
          "cursor-pointer text-muted-foreground",
          "hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
          className,
        )}
      >
        {formatPhoneForDisplay(phone)}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-xs *:p-zero">
        <TooltipProvider>
          <div className="grid gap-xs">
            {actions.map((action) => {
              const Icon = action.icon;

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
                        target={action.key === "whatsapp" ? "_blank" : undefined}
                        rel={action.key === "whatsapp" ? "noreferrer" : undefined}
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
                render={<button type="button" onClick={handleCopyPhone} />}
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
