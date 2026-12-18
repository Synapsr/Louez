"use client";

import { useEffect, useState } from "react";
import { ChevronDown, ExternalLink, ListChecks } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { StepMarker } from "@louez/ui/components/step-marker";
import { cn } from "@louez/utils";

import type { DemoGuideLink } from "@/lib/demo/demo-dashboard";

import { trackDemoStep } from "./track-demo-step";

const STORAGE_KEY = "louez-demo-guide";

interface GuideMemory {
  open: boolean;
  done: string[];
}

function readMemory(storeId: string): GuideMemory {
  try {
    const raw = window.localStorage.getItem(`${STORAGE_KEY}:${storeId}`);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<GuideMemory>;
      return { open: parsed.open !== false, done: Array.isArray(parsed.done) ? parsed.done : [] };
    }
  } catch {
    // No storage (private window): the guide starts as it would the first time.
  }
  // Folded: the visitor comes from the storefront to see their booking, the
  // guide waits for them in its corner.
  return { open: false, done: [] };
}

function writeMemory(storeId: string, memory: GuideMemory): void {
  try {
    window.localStorage.setItem(`${STORAGE_KEY}:${storeId}`, JSON.stringify(memory));
  } catch {
    // Nothing to keep it in.
  }
}

const STEP_EVENTS = {
  book: "storefront_opened",
  see_booking: "booking_opened",
  check_in: "check_in_opened",
  deposit: "deposit_opened",
} as const;

/**
 * « À essayer »: the few things that show the trade's day in Louez, each a
 * link into the demo store. A small card in a corner, folded until opened,
 * which folds away again when a step is opened; the steps opened are ticked,
 * in this browser only.
 */
export const DemoGuide = ({ storeId, steps }: { storeId: string; steps: DemoGuideLink[] }) => {
  const t = useTranslations("demo.guide");
  const [memory, setMemory] = useState<GuideMemory>({ open: false, done: [] });

  useEffect(() => {
    setMemory(readMemory(storeId));
  }, [storeId]);

  const update = (next: GuideMemory) => {
    setMemory(next);
    writeMemory(storeId, next);
  };

  const markDone = (key: DemoGuideLink["key"]) => {
    trackDemoStep(STEP_EVENTS[key], key);
    // The card folds away to leave the page it opens in view.
    update({ open: false, done: memory.done.includes(key) ? memory.done : [...memory.done, key] });
  };

  const doneCount = steps.filter((step) => memory.done.includes(step.key)).length;

  return (
    <aside
      className={cn(
        "fixed right-(--space-xl) bottom-[calc(var(--dashboard-tabbar-h,0px)+var(--space-xl))] z-40 flex max-h-[calc(100dvh-var(--dashboard-tabbar-h,0px)-5rem)] w-[calc(100vw-2*var(--space-xl))] max-w-sm flex-col",
        "corner-xl edge-s",
        "bg-card shadow-raised",
      )}
      aria-label={t("title")}
    >
      <button
        type="button"
        className={cn(
          "flex w-full shrink-0 items-center gap-m",
          "px-xl py-l",
          "text-left text-body-m font-heavy",
        )}
        aria-expanded={memory.open}
        onClick={() => update({ ...memory, open: !memory.open })}
      >
        <ListChecks className="size-4 text-foreground" aria-hidden />
        <span className="flex-1">{t("title")}</span>
        <span className="text-body-s font-regular text-muted-foreground">
          {t("progress", { done: doneCount, total: steps.length })}
        </span>
        <ChevronDown
          className={cn("size-4 transition-transform", memory.open ? "rotate-180" : "")}
          aria-hidden
        />
      </button>
      {memory.open ? (
        <ol className="space-y-xs overflow-y-auto overscroll-contain edge-t-s px-m py-m">
          {steps.map((step, index) => {
            const done = memory.done.includes(step.key);
            const content = (
              <>
                {/* A done step is ink, as in the steppers. The link's text names
                    the step: the marker stays out of it. */}
                <StepMarker
                  state={done ? "done" : "upcoming"}
                  size="sm"
                  className="mt-xxs"
                  aria-hidden
                >
                  {index + 1}
                </StepMarker>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-xs text-body-m font-medium">
                    {step.title}
                    {step.external ? (
                      <ExternalLink className="size-3 text-muted-foreground" aria-hidden />
                    ) : null}
                  </span>
                  <span className="block text-body-s text-muted-foreground">
                    {step.description}
                  </span>
                </span>
              </>
            );
            const className = "flex gap-l corner-m px-m py-m hover:bg-muted";
            return (
              <li key={step.key}>
                {step.external ? (
                  <a
                    href={step.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={className}
                    onClick={() => markDone(step.key)}
                  >
                    {content}
                  </a>
                ) : (
                  <Link href={step.href} className={className} onClick={() => markDone(step.key)}>
                    {content}
                  </Link>
                )}
              </li>
            );
          })}
        </ol>
      ) : null}
    </aside>
  );
};
