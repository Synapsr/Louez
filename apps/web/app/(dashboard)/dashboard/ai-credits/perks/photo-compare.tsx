"use client";

import { useState, type CSSProperties } from "react";

import Image from "next/image";

import { ChevronsLeftRight } from "lucide-react";
import { useTranslations } from "next-intl";

import { cn } from "@louez/utils";

import styles from "./perks.module.css";

const BEFORE_SRC = "/images/ai-image-examples/enhance-example-1-before.webp";
const AFTER_SRC = "/images/ai-image-examples/enhance-example-1-after.webp";
/**
 * The tile is about 320px wide at every width (a third of the card, or 80%
 * of a phone): the optimizer serves 384 to 1080px, never the 1600px file.
 */
const SIZES = "320px";

/**
 * Before and after an enhancement, one photo split by a handle the merchant
 * can drag, or move with the arrow keys (a native range, named "Avant /
 * Après"). The pictures themselves are decorative. The result has an alpha
 * channel: it sits on a light neutral ground in both themes, as a product
 * photo does on a light storefront.
 *
 * The range covers the picture but only its thumb takes the pointer (see
 * `.range`), and the thumb's centre runs from 22px to the width minus 22px:
 * the knob and the split follow that same line.
 */
export const PhotoCompare = () => {
  const t = useTranslations("dashboard.products.form");
  const [position, setPosition] = useState(50);
  // Runtime value: where the split stands, from the range's own geometry.
  const style = {
    "--split": `calc(22px + (100% - 44px) * ${position / 100})`,
  } as CSSProperties;

  return (
    <div
      style={style}
      className="bg-well dark:bg-photo-ground relative isolate aspect-4/3 overflow-hidden rounded-xl select-none"
    >
      <Image
        src={AFTER_SRC}
        alt=""
        aria-hidden
        width={1600}
        height={1200}
        sizes={SIZES}
        className="absolute inset-0 size-full object-cover"
      />
      <div className="absolute inset-0 [clip-path:inset(0_calc(100%_-_var(--split))_0_0)]">
        <Image
          src={BEFORE_SRC}
          alt=""
          aria-hidden
          width={800}
          height={600}
          sizes={SIZES}
          className="size-full object-cover"
        />
      </div>
      {/* A hairline: the white "before" would otherwise melt into a light card. */}
      <span
        aria-hidden
        className="ring-foreground/8 pointer-events-none absolute inset-0 rounded-[inherit] ring-1 ring-inset"
      />

      <input
        type="range"
        min={0}
        max={100}
        value={position}
        onChange={(event) => setPosition(Number(event.target.value))}
        aria-label={t("aiEnhanceDialogTitle")}
        className={cn(
          styles.range,
          "peer absolute inset-x-0 top-1/2 m-0 h-11 w-full -translate-y-1/2 outline-none",
        )}
      />
      {/* The split and its knob: drawn, not hit (the thumb above takes the pointer). */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-y-0 left-(--split) w-0.5 -translate-x-1/2 bg-white shadow-[0_0_0_1px_oklch(0_0_0/15%)]"
      />
      <span
        aria-hidden
        className={cn(
          "pointer-events-none absolute top-1/2 left-(--split) flex size-8 -translate-1/2 items-center justify-center rounded-full border border-[oklch(0.6_0_0)] bg-white text-[oklch(0.3_0_0)] shadow-[0_2px_8px_oklch(0_0_0/25%)]",
          // Solid rose: the halo sits on the photo, the same in both themes.
          "peer-focus-visible:ring-[3px] peer-focus-visible:ring-[oklch(0.55_0.2_355)]",
        )}
      >
        <ChevronsLeftRight className="size-4" />
      </span>
    </div>
  );
};
