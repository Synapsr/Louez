"use client";

import { useEffect, useId, useRef, useState } from "react";

import { useTranslations } from "next-intl";

import { cn } from "@louez/utils";

interface CustomerNotePreviewProps {
  note: string | null | undefined;
  className?: string;
}

/**
 * The customer's own note, read-only, where the team meets the customer
 * (a reservation, the pickup). Two lines, and "Lire plus" only when the
 * text really runs past them. Nothing when the note is empty.
 */
export function CustomerNotePreview({ note, className }: CustomerNotePreviewProps) {
  const t = useTranslations("dashboard.customers.notes");
  const tCommon = useTranslations("common");
  const textId = useId();
  const textRef = useRef<HTMLParagraphElement>(null);
  const [isExpanded, setIsExpanded] = useState(false);
  const [isClamped, setIsClamped] = useState(false);
  const text = note?.trim() ?? "";

  // Measured while clamped: the width (and so the wrap) changes with the layout.
  useEffect(() => {
    const element = textRef.current;
    if (!element || isExpanded) return;
    const measure = () => setIsClamped(element.scrollHeight > element.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [text, isExpanded]);

  if (!text) return null;

  return (
    <div className={cn("corner-l bg-muted px-l py-l text-body-m", className)}>
      <p className="text-body-s font-medium text-muted-foreground">{t("title")}</p>
      <p
        ref={textRef}
        id={textId}
        className={cn("mt-xxs whitespace-pre-wrap break-words", !isExpanded && "line-clamp-2")}
      >
        {text}
      </p>
      {(isClamped || isExpanded) && (
        <button
          type="button"
          aria-expanded={isExpanded}
          aria-controls={textId}
          onClick={() => setIsExpanded((expanded) => !expanded)}
          // The hit area grows to 44 px without moving the text around it.
          className="relative mt-xs corner-s text-body-s font-medium text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none after:absolute after:-inset-x-2 after:-inset-y-3.5 after:content-['']"
        >
          {isExpanded ? tCommon("readLess") : tCommon("readMore")}
        </button>
      )}
    </div>
  );
}
