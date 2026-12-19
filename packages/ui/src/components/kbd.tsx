"use client";

import type * as React from "react";

import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { type VariantProps, cva } from "class-variance-authority";
import { CornerDownLeft } from "lucide-react";

import { cn } from "@louez/utils";

const kbdVariants = cva("font-data text-body-xs [&_svg]:pointer-events-none [&_svg]:shrink-0", {
  defaultVariants: {
    size: "default",
    variant: "key",
  },
  variants: {
    variant: {
      // A key cap: a small stone chip with a hairline.
      key: "inline-flex items-center justify-center corner-s edge-s bg-muted font-medium text-muted-foreground",
      // The faint shortcut inside a button (« ⌘S »): the button's own ink,
      // dimmed.
      inline: "text-current/70",
    },
    size: {
      default: "",
      // A key holding an arrow or a return icon.
      icon: "[&_svg:not([class*='size-'])]:size-3",
    },
  },
  compoundVariants: [
    { variant: "key", size: "default", className: "px-s py-xxs" },
    { variant: "key", size: "icon", className: "p-xxs" },
  ],
});

type KbdProps = useRender.ComponentProps<"kbd"> & VariantProps<typeof kbdVariants>;

const KEY_GLYPH = /([⌘⌥⇧⌃↵])/;

/**
 * The mono face draws ⌘ ⌥ ⇧ ⌃ about 3/4 of a capital's height, floating above
 * the baseline: next to « K » they read a size smaller. Each one is set 1.35em
 * (its ink then matches the cap height) and lowered 0.11em onto the letters'
 * centre; a zero line height and a transform keep the key's height as is.
 * The return key's ↵ falls back to another face, smaller and lower than ⌘:
 * it is drawn as an icon instead, the glyph kept for screen readers.
 */
function withModifierGlyphs(children: React.ReactNode): React.ReactNode {
  if (typeof children !== "string" || !KEY_GLYPH.test(children)) return children;
  return (
    <span>
      {children.split(KEY_GLYPH).map((part, index) =>
        index % 2 === 0 ? (
          part
        ) : part === "↵" ? (
          <span key={index} data-slot="kbd-return" className="inline-block align-[-0.2em]">
            <CornerDownLeft aria-hidden className="block size-[1.2em]" />
            <span className="sr-only">{part}</span>
          </span>
        ) : (
          <span
            key={index}
            data-slot="kbd-modifier"
            className="inline-block translate-y-[0.11em] text-[1.35em] leading-[0]"
          >
            {part}
          </span>
        ),
      )}
    </span>
  );
}

/** A keyboard key or shortcut. `inline` is the faint one inside a button. */
function Kbd({ className, variant, size, render, children, ...props }: KbdProps) {
  const defaultProps = {
    className: cn(kbdVariants({ size, variant }), className),
    "data-slot": "kbd",
    "data-variant": variant ?? "key",
  };

  return useRender({
    defaultTagName: "kbd",
    props: mergeProps<"kbd">(defaultProps, { ...props, children: withModifierGlyphs(children) }),
    render,
  });
}

/** Keys pressed together or in a row (« ⌘ K », « ↑ ↓ »). */
function KbdGroup({ className, render, ...props }: useRender.ComponentProps<"span">) {
  const defaultProps = {
    className: cn("inline-flex items-center gap-xs", className),
    "data-slot": "kbd-group",
  };

  return useRender({
    defaultTagName: "span",
    props: mergeProps<"span">(defaultProps, props),
    render,
  });
}

/**
 * A shortcut as it is shown everywhere (menus, tooltips): one key cap per
 * step. A sequence's label (« N R ») gives one `Kbd` per key, a small gap
 * apart; a chord (« ⌘K ») stays one cap. Anything but a string is one cap.
 */
function KbdShortcut({
  keys,
  className,
  ...props
}: Omit<useRender.ComponentProps<"span">, "children"> & { keys: React.ReactNode }) {
  // « N R » is a sequence: one cap per key. « ⌘ K » holds a modifier, so it is
  // one combination pressed together: a single cap, like the search field's.
  const parts = typeof keys === "string" ? keys.trim().split(/\s+/).filter(Boolean) : null;
  const isCombination = parts?.some((part) =>
    /^(?:[⌘⌥⇧⌃]|ctrl|alt|shift|cmd|meta)\+?$/i.test(part),
  );
  const steps = parts && !isCombination ? parts : null;

  return (
    <KbdGroup className={cn("shrink-0 whitespace-nowrap", className)} {...props}>
      {steps ? (
        steps.map((step, index) => <Kbd key={`${index}-${step}`}>{step}</Kbd>)
      ) : (
        <Kbd>{keys}</Kbd>
      )}
    </KbdGroup>
  );
}

export { Kbd, KbdGroup, KbdShortcut, kbdVariants, type KbdProps };
