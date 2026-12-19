"use client";

import * as React from "react";

import { OTPInput, OTPInputContext } from "input-otp";
import { MinusIcon } from "lucide-react";

import { cn } from "@louez/utils";

interface OTPSlot {
  char: string | null;
  hasFakeCaret: boolean;
  isActive: boolean;
}

interface OTPContextValue {
  slots: OTPSlot[];
}

function InputOTP({
  className,
  containerClassName,
  ...props
}: React.ComponentProps<typeof OTPInput> & {
  containerClassName?: string;
}) {
  return (
    <OTPInput
      data-slot="input-otp"
      containerClassName={cn("flex items-center gap-2 has-disabled:opacity-50", containerClassName)}
      className={cn(
        // iOS zooms the page in when a focused field renders below 16px.
        // input-otp sizes its hidden input from --root-height, which is only
        // set after mount — with autoFocus the field is focused before that and
        // falls back to the inherited size. Clamping keeps the library's
        // sizing while guaranteeing Safari never auto-zooms on focus.
        "text-[length:max(16px,var(--root-height,16px))]! disabled:cursor-not-allowed",
        className,
      )}
      {...props}
    />
  );
}

function InputOTPGroup({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="input-otp-group"
      className={cn("flex items-center in-[.theme-lagon]:gap-m", className)}
      {...props}
    />
  );
}

function InputOTPSlot({
  index,
  className,
  ...props
}: React.ComponentProps<"div"> & {
  index: number;
}) {
  const inputOTPContext = React.useContext(OTPInputContext) as OTPContextValue | null;
  const { char, hasFakeCaret, isActive } = inputOTPContext?.slots[index] ?? {};

  return (
    <div
      data-slot="input-otp-slot"
      data-active={isActive}
      className={cn(
        "relative flex h-9 w-9 items-center justify-center",
        "edge-y-s edge-r-s",
        "text-body-m",
        "border-input transition-all outline-none",
        "data-[active=true]:border-ring data-[active=true]:ring-ring/50 data-[active=true]:aria-invalid:ring-destructive/20",
        "dark:data-[active=true]:aria-invalid:ring-destructive/40",
        "aria-invalid:border-destructive",
        "data-[active=true]:aria-invalid:border-destructive",
        "dark:bg-input/30",
        "first:corner-l-s first:edge-l-s",
        "last:corner-r-s",
        "data-[active=true]:z-10 data-[active=true]:ring-[3px]",
        // Back office: separate 12px boxes, the active one ringed in Outremer.
        "in-[.theme-lagon]:edge-s in-[.theme-lagon]:corner-l in-[.theme-lagon]:first:corner-l in-[.theme-lagon]:last:corner-l in-[.theme-lagon]:data-[active=true]:ring-2",
        char && "bg-muted/30",
        className,
      )}
      {...props}
    >
      {char}
      {hasFakeCaret && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="animate-caret-blink bg-foreground h-4 w-px duration-1000" />
        </div>
      )}
    </div>
  );
}

function InputOTPSeparator({ ...props }: React.ComponentProps<"div">) {
  return (
    <div data-slot="input-otp-separator" role="separator" {...props}>
      <MinusIcon />
    </div>
  );
}

export { InputOTP, InputOTPGroup, InputOTPSlot, InputOTPSeparator };
