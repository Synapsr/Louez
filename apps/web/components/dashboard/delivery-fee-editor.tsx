"use client";

import { useRef, useState, type ReactNode } from "react";
import { PenLine, RotateCcw } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  Button,
  InputPrice,
  Label,
  Popover,
  PopoverPopup,
  PopoverTitle,
  PopoverTrigger,
} from "@louez/ui";
import { getCurrencySymbol } from "@louez/utils";

interface DeliveryFeeEditorProps {
  fee: number;
  /** The fee was set by hand: what the store's rates ask, and the way back to them. */
  automaticFeeNote: string | null;
  currency: string;
  /** Sets the fee by hand; null leaves it to the store's rates. */
  onManualFeeChange: (fee: number | null) => void;
  /** The amount, which opens the popover with its pencil. */
  children: ReactNode;
}

/** The delivery fee set by hand: another amount, offered in a click, or back to the store's rates. */
export const DeliveryFeeEditor = ({
  fee,
  automaticFeeNote,
  currency,
  onManualFeeChange,
  children,
}: DeliveryFeeEditorProps) => {
  const t = useTranslations("dashboard.reservations.manualForm");
  const [isOpen, setIsOpen] = useState(false);
  // The field keeps what is typed; this is the amount it last committed.
  const draftRef = useRef(fee);

  const change = (next: number | null) => {
    onManualFeeChange(next);
    setIsOpen(false);
  };
  // Left as it was, nothing is set by hand.
  const apply = () => (draftRef.current === fee ? setIsOpen(false) : change(draftRef.current));

  return (
    <Popover
      open={isOpen}
      onOpenChange={(open) => {
        if (open) draftRef.current = fee;
        setIsOpen(open);
      }}
    >
      <PopoverTrigger
        render={
          <button
            type="button"
            aria-label={t("deliveryFeeOverride.title")}
            data-attr="reservation-delivery-fee-edit"
            className="group/price -my-xs -me-s flex shrink-0 items-center gap-s corner-m px-s py-xs outline-none transition-colors hover:bg-accent focus-visible:ring-1 focus-visible:ring-ring/50 data-popup-open:bg-accent pointer-coarse:min-h-11"
          />
        }
      >
        <PenLine
          aria-hidden
          className="size-3.5 text-muted-foreground opacity-60 transition-opacity group-hover/price:opacity-100"
        />
        {children}
      </PopoverTrigger>
      <PopoverPopup align="end" className="w-72">
        <div className="flex flex-col gap-l p-s">
          <PopoverTitle className="text-body-m font-medium">
            {t("deliveryFeeOverride.title")}
          </PopoverTitle>
          <div className="space-y-xs">
            <Label className="text-body-s text-muted-foreground">
              {t("deliveryFeeOverride.newAmount")}
            </Label>
            {/* Enter commits the field first, then bubbles here. */}
            <div
              className="flex items-center gap-s"
              onKeyDown={(event) => {
                if (event.key === "Enter" && event.target instanceof HTMLInputElement) apply();
              }}
            >
              <InputPrice
                value={fee}
                onValueCommitted={(amount) => {
                  draftRef.current = amount;
                }}
                suffix={getCurrencySymbol(currency)}
                ariaLabel={t("deliveryFeeOverride.newAmount")}
                className="w-full"
                wrapperClassName="min-w-0 flex-1"
              />
              <Button
                type="button"
                variant="outline"
                data-attr="reservation-delivery-fee-offer"
                onClick={() => change(0)}
              >
                {t("deliveryFeeOverride.offer")}
              </Button>
            </div>
          </div>
          <Button
            type="button"
            className="w-full"
            data-attr="reservation-delivery-fee-apply"
            onClick={apply}
          >
            {t("priceOverride.apply")}
          </Button>
          {automaticFeeNote !== null && (
            <div className="space-y-xs">
              <Button
                type="button"
                variant="outline"
                className="w-full"
                data-attr="reservation-delivery-fee-reset"
                onClick={() => change(null)}
              >
                <RotateCcw data-slot="icon" />
                {t("priceOverride.resetAuto")}
              </Button>
              <p className="text-center text-body-s text-muted-foreground tabular-nums">
                {automaticFeeNote}
              </p>
            </div>
          )}
        </div>
      </PopoverPopup>
    </Popover>
  );
};
