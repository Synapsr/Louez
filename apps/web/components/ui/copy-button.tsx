"use client";

import { Check, Copy } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button, type ButtonProps } from "@louez/ui";
import { useCopyToClipboard } from "@louez/ui/hooks/use-copy-to-clipboard";

type CopyButtonProps = {
  /** Text copied to the clipboard on click. */
  value: string;
  /** Optional visible label next to the icon. */
  label?: string;
  /** Optional label shown while in the copied state. */
  copiedLabel?: string;
  /** Accessible name of the icon-only button (no `label`); « Copier » by default. */
  ariaLabel?: string;
  className?: string;
  size?: ButtonProps["size"];
  variant?: ButtonProps["variant"];
};

export const CopyButton = ({
  value,
  label,
  copiedLabel,
  ariaLabel,
  className,
  size = "icon",
  variant = "ghost",
}: CopyButtonProps) => {
  const t = useTranslations("common");
  const { copy, copied } = useCopyToClipboard();
  // Without a visible label the button is an icon: it still needs a name.
  const accessibleName = label ? undefined : (ariaLabel ?? t("copy"));

  return (
    <Button
      type="button"
      size={size}
      variant={variant}
      className={className}
      aria-label={accessibleName}
      onClick={() => void copy(value)}
    >
      {copied ? <Check className="text-success" /> : <Copy />}
      {copied ? (copiedLabel ?? label) : label}
    </Button>
  );
};
