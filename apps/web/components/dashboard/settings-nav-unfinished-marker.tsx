"use client";

import { useEffect, useRef, useState } from "react";

import { useTranslations } from "next-intl";

import { Tooltip, TooltipPopup, TooltipTrigger } from "@louez/ui";
import { cn } from "@louez/utils";

import styles from "./settings-nav-unfinished-marker.module.css";

/** Space kept between the label and the marker. */
const MARKER_GAP_PX = 8;

const PILL_CLASSES =
  "bg-badge-warning-background text-badge-warning-foreground inline-flex items-center gap-[5px] rounded-full px-[7px] py-0.5 text-[10.5px] leading-4 font-extrabold whitespace-nowrap";

/**
 * "À terminer", on the right of a settings row whose feature was started and
 * left unfinished: a pill with a pulsing dot. When the label would not fit
 * beside it (a narrow menu, a longer language), only the dot stays, with the
 * words in a tooltip on hover and keyboard focus.
 *
 * It goes right after the row's label, inside the row (a flex line): it
 * measures the label's full width against the row's to choose.
 */
export const SettingsNavUnfinishedMarker = ({ className }: { className?: string }) => {
  const t = useTranslations("dashboard.settings.settingsNavigation.unfinished");
  const rootRef = useRef<HTMLSpanElement>(null);
  const measureRef = useRef<HTMLSpanElement>(null);
  const [compact, setCompact] = useState(false);

  useEffect(() => {
    const root = rootRef.current;
    const row = root?.parentElement;
    const label = root?.previousElementSibling;
    const pill = measureRef.current;
    if (!root || !row || !(label instanceof HTMLElement) || !pill) return;

    const measure = () => {
      const style = getComputedStyle(row);
      const gap = Number.parseFloat(style.columnGap) || 0;
      const inner =
        row.clientWidth -
        (Number.parseFloat(style.paddingLeft) || 0) -
        (Number.parseFloat(style.paddingRight) || 0);
      // Whatever else sits in the row (a chevron on a phone).
      let others = 0;
      for (const child of row.children) {
        if (child !== root && child !== label) {
          others += child.getBoundingClientRect().width + gap;
        }
      }
      // The text's own width, even where the label stretches or truncates it.
      const range = document.createRange();
      range.selectNodeContents(label);
      const labelWidth = range.getBoundingClientRect().width;
      setCompact(labelWidth + gap + MARKER_GAP_PX + pill.offsetWidth + others > inner);
    };

    measure();
    const resizeObserver =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    resizeObserver?.observe(row);
    void document.fonts?.ready.then(measure);

    return () => resizeObserver?.disconnect();
  }, []);

  return (
    <span
      ref={rootRef}
      className={cn("relative ml-auto flex shrink-0 items-center pl-2", className)}
    >
      {/* A hidden copy of the pill, measured to know whether it fits. */}
      <span ref={measureRef} aria-hidden="true" className={cn(PILL_CLASSES, "invisible absolute")}>
        <span className={styles.dot} />
        {t("label")}
      </span>

      {compact ? (
        <Tooltip>
          <TooltipTrigger
            render={<span />}
            tabIndex={0}
            role="img"
            aria-label={t("tooltip")}
            className="focus-visible:ring-ring grid size-4 cursor-help place-items-center rounded-full focus-visible:ring-2 focus-visible:outline-none"
          >
            <span className={styles.dot} />
          </TooltipTrigger>
          <TooltipPopup>{t("tooltip")}</TooltipPopup>
        </Tooltip>
      ) : (
        <span className={PILL_CLASSES}>
          <span aria-hidden="true" className={styles.dot} />
          {t("label")}
        </span>
      )}
    </span>
  );
};
