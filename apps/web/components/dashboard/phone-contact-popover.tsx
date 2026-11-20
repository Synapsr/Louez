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

  const handleCopyPhone = async () => {
    try {
      await navigator.clipboard.writeText(phone);
      toastManager.add({ title: t("copySuccess"), type: "success" });
    } catch {
      toastManager.add({ title: t("copyError"), type: "error" });
    }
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
          "cursor-pointer text-sm text-muted-foreground underline-offset-4 hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
          className,
        )}
      >
        {formatPhoneForDisplay(phone)}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-1 *:p-0">
        <TooltipProvider>
          <div className="grid gap-1">
            {actions.map((action) => {
              const Icon = action.icon;

              return (
                <Tooltip key={action.key}>
                  <TooltipTrigger
                    className="flex h-9 items-center gap-2 rounded-md px-2 text-sm outline-none hover:bg-accent focus-visible:bg-accent"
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
                className="flex h-9 w-full items-center gap-2 rounded-md px-2 text-left text-sm outline-none hover:bg-accent focus-visible:bg-accent"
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
