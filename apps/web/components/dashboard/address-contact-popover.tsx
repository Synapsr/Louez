"use client";

import { Copy, Map as MapIcon, MapPinned } from "lucide-react";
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

interface AddressContactPopoverProps {
  /** The postal address, as copied: "14 quai d'Aiguillon, 29900 Concarneau". */
  address: string;
  /** What the maps search for, the place's name first when it has one. Defaults to `address`. */
  query?: string;
  /** The trigger's look: the caller's, as the trigger is its own content. */
  className?: string;
  disabled?: boolean;
  /** The trigger's content (a place over two lines, say). */
  children: ReactNode;
  /** Analytics: the trigger's `data-attr`, each option's suffixed with its key. */
  dataAttr?: string;
}

export const AddressContactPopover = ({
  address,
  query,
  className,
  disabled = false,
  children,
  dataAttr,
}: AddressContactPopoverProps) => {
  const t = useTranslations("dashboard.addressContact");
  const encodedQuery = encodeURIComponent(query?.trim() || address);

  const { copy } = useCopyToClipboard({
    onCopy: () => toastManager.add({ title: t("copySuccess"), type: "success" }),
    onError: () => toastManager.add({ title: t("copyError"), type: "error" }),
  });

  const handleCopyAddress = () => {
    void copy(address);
  };

  const actions = [
    {
      key: "google-maps",
      href: `https://www.google.com/maps/search/?api=1&query=${encodedQuery}`,
      icon: MapPinned,
      label: t("googleMaps"),
      tooltip: t("googleMapsTooltip"),
    },
    {
      key: "apple-maps",
      href: `https://maps.apple.com/?q=${encodedQuery}`,
      icon: MapIcon,
      label: t("appleMaps"),
      tooltip: t("appleMapsTooltip"),
    },
  ];

  return (
    <Popover>
      <PopoverTrigger disabled={disabled} data-attr={dataAttr} className={className}>
        {children}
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
                        target="_blank"
                        rel="noreferrer"
                        data-attr={dataAttr ? `${dataAttr}-${action.key}` : undefined}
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
                render={
                  <button
                    type="button"
                    onClick={handleCopyAddress}
                    data-attr={dataAttr ? `${dataAttr}-copy` : undefined}
                  />
                }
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
