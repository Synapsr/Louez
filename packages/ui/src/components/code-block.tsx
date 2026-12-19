"use client";

import type * as React from "react";

import { CopyFieldButton } from "@louez/ui/components/copy-field";
import { useCopyToClipboard } from "@louez/ui/hooks/use-copy-to-clipboard";
import { cn } from "@louez/ui/lib/utils";

type CodeBlockProps = Omit<React.ComponentProps<"div">, "children"> & {
  /** The code, shown as is. */
  code: string;
  /** Accessible name of the copy button; without it, no copy button. */
  copyLabel?: string;
  /** Announced to screen readers once the code is copied. */
  copiedLabel?: string;
  /** Wraps long lines instead of scrolling them sideways. */
  wrap?: boolean;
};

/**
 * A snippet to read or copy (a command, an embed code): monospace text on a
 * well, scrolling sideways unless `wrap`, with an optional copy button in the
 * top-end corner.
 */
function CodeBlock({
  code,
  copyLabel,
  copiedLabel,
  wrap = false,
  className,
  ...props
}: CodeBlockProps) {
  const { copy, copied } = useCopyToClipboard();
  const hasCopy = copyLabel !== undefined;

  return (
    <div data-slot="code-block" className={cn("relative corner-l bg-muted", className)} {...props}>
      <pre
        data-slot="code-block-pre"
        className={cn(
          "overflow-x-auto p-l font-data text-body-s",
          wrap && "break-all whitespace-pre-wrap",
          // Keeps the first line clear of the copy button (its 32px and the
          // inset around it).
          hasCopy && "pe-[calc(--spacing(8)+var(--space-xs)*2)]",
        )}
      >
        <code data-slot="code-block-code">{code}</code>
      </pre>
      {hasCopy ? (
        <div data-slot="code-block-actions" className="absolute top-0 end-0 p-xs">
          <CopyFieldButton
            copied={copied}
            copyLabel={copyLabel}
            copiedLabel={copiedLabel}
            onClick={() => void copy(code)}
          />
        </div>
      ) : null}
    </div>
  );
}

export { CodeBlock, type CodeBlockProps };
