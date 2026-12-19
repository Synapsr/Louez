"use client";

import type { ComponentType, ReactNode } from "react";

import { Check, LoaderCircle, X } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button, DisabledControlsProvider, DrawerTitle } from "@louez/ui";

import type { CustomerFieldSaveStatus } from "./use-customer-field-autosave";

interface CustomerFieldSheetHeaderProps {
  title: string;
  /** What the field is: its type, or "Champ Louez". */
  kind: { icon: ComponentType<{ className?: string }>; label: string };
  /** Omitted where nothing is saved as it changes (a field being created, a locked one). */
  status?: CustomerFieldSaveStatus;
  /** The field's "⋯"; only the store's own fields have one. */
  menu?: ReactNode;
  onClose: () => void;
}

/** The Drawer's top: which field, what it is, and whether the last change is saved. */
export const CustomerFieldSheetHeader = ({
  title,
  kind: { icon: KindIcon, label: kindLabel },
  status = "idle",
  menu,
  onClose,
}: CustomerFieldSheetHeaderProps) => {
  const t = useTranslations("dashboard.settings.customerFields.builder.inspector");

  return (
    <div className="flex items-start gap-l edge-b-s px-xl py-xl sm:px-xxl">
      <div className="min-w-0 flex-1">
        <DrawerTitle className="line-clamp-2 text-body-l font-heavy break-words">
          {title}
        </DrawerTitle>
        <p className="text-muted-foreground mt-xs flex flex-wrap items-center gap-x-m gap-y-xs text-body-s">
          <span className="inline-flex items-center gap-xs">
            <KindIcon aria-hidden className="size-3.5" />
            {kindLabel}
          </span>
          <span aria-live="polite" className="inline-flex items-center gap-xs">
            {status === "saving" && (
              <>
                <LoaderCircle aria-hidden className="size-3.5 animate-spin" />
                {t("saving")}
              </>
            )}
            {status === "saved" && (
              <>
                <Check aria-hidden className="text-reservation-confirmed size-3.5" />
                {t("saved")}
              </>
            )}
          </span>
        </p>
      </div>
      <div className="-me-s -mt-xxs flex shrink-0 items-center gap-xs">
        {menu}
        {/* Closing only changes the view: read-only members may too. */}
        <DisabledControlsProvider disabled={false}>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            touch
            aria-label={t("close")}
            // Full screen on a phone: the way out reads as a button, like every Drawer's.
            className="text-muted-foreground max-sm:bg-muted"
            onClick={onClose}
          >
            <X className="size-4" />
          </Button>
        </DisabledControlsProvider>
      </div>
    </div>
  );
};
