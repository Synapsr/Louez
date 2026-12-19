"use client";

import { type ReactNode, type RefObject, useEffect, useRef, useState } from "react";

import { motion } from "motion/react";

import { ActionBar } from "@louez/ui/components/action-bar";
import { Progress } from "@louez/ui/components/progress";
import { StepMarker } from "@louez/ui/components/step-marker";
import { cn } from "@louez/utils";

interface Step {
  id: string;
  title: string;
  description?: string;
}

interface StepperProps {
  steps: Step[];
  currentStep: number;
  onStepClick?: (stepIndex: number) => void;
  className?: string;
}

const SPRING = { type: "spring", duration: 0.55, bounce: 0 } as const;

export function Stepper({ steps, currentStep, onStepClick, className }: StepperProps) {
  const progress = steps.length > 1 ? currentStep / (steps.length - 1) : 0;

  return (
    <nav aria-label="Progress" className={cn("w-full", className)}>
      {/* Desktop */}
      <div className="hidden sm:block">
        <ol className="relative flex min-h-14 items-start justify-between">
          {/* Track (background) — spans from center of first chip to center of last chip */}
          <span aria-hidden className="bg-border absolute top-3 right-3 left-3 h-px" />
          {/* Track (filled) */}
          <motion.span
            aria-hidden
            className="bg-primary absolute top-3 right-3 left-3 h-px origin-left"
            initial={false}
            animate={{ scaleX: progress }}
            transition={SPRING}
          />

          {steps.map((step, index) => {
            const isCompleted = index < currentStep;
            const isCurrent = index === currentStep;
            const isReachable = isCompleted || isCurrent;
            const isClickable = !!onStepClick && isReachable;
            const isFirst = index === 0 && steps.length > 1;
            const isLast = index === steps.length - 1 && steps.length > 1;

            return (
              <li key={step.id} className="relative z-10">
                <button
                  type="button"
                  onClick={() => isClickable && onStepClick?.(index)}
                  disabled={!isClickable}
                  aria-current={isCurrent ? "step" : undefined}
                  className={cn(
                    "group relative -my-m flex w-6 flex-col items-center py-m",
                    isClickable && "cursor-pointer active:scale-[0.98]",
                    !isReachable && "opacity-100",
                  )}
                  style={{
                    transitionProperty: "opacity, transform",
                    transitionDuration: "200ms",
                  }}
                >
                  {/* Chip — the back office reads the current step Outremer
                      (chosen) and done steps ink, flat (StepMarker). */}
                  <StepMarker
                    state={isCompleted ? "done" : isCurrent ? "current" : "upcoming"}
                  >
                    {index + 1}
                  </StepMarker>

                  {/* Label */}
                  <span
                    className={cn(
                      "absolute top-full mt-m whitespace-nowrap pb-xs",
                      "text-body-m tracking-xs transition-colors duration-200 ease-out",
                      isFirst ? "left-0" : isLast ? "right-0" : "left-1/2 -translate-x-1/2",
                      isCurrent
                        ? "text-foreground font-medium"
                        : isCompleted
                          ? "text-foreground/80"
                          : "text-muted-foreground",
                    )}
                  >
                    {step.title}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      {/* Mobile */}
      <div className="sm:hidden">
        <div className="mb-m flex items-baseline justify-between">
          <span className="text-foreground text-body-m font-medium tracking-xs">
            {steps[currentStep]?.title}
          </span>
          <span className="text-muted-foreground text-body-s tabular-nums">
            {currentStep + 1} / {steps.length}
          </span>
        </div>
        {/* The text above already says where the visitor stands. */}
        <Progress aria-hidden segments={steps.length} size="xs" value={currentStep + 1} />
        {steps[currentStep]?.description && (
          <p className="text-muted-foreground mt-s text-body-s">
            {steps[currentStep]?.description}
          </p>
        )}
      </div>
    </nav>
  );
}

interface StepContentProps {
  children: ReactNode;
  className?: string;
  direction?: "forward" | "backward";
}

/**
 * A step sliding in. Once it has settled it drops its `filter` and
 * `will-change`: either one makes it the containing block of a `fixed` child,
 * and a checkbox's hidden native input is one. Pinned to the top of the step,
 * that input pulled the page up each time a label focused it.
 */
export function StepContent({ children, className, direction = "forward" }: StepContentProps) {
  const [settled, setSettled] = useState(false);

  return (
    <motion.div
      initial={{
        opacity: 0,
        x: direction === "forward" ? 16 : -16,
        filter: "blur(4px)",
      }}
      animate={{ opacity: 1, x: 0, filter: "blur(0px)", transitionEnd: { filter: "none" } }}
      transition={{ type: "spring", duration: 0.45, bounce: 0 }}
      onAnimationComplete={() => setSettled(true)}
      className={className}
      style={settled ? undefined : { willChange: "transform, opacity, filter" }}
    >
      {children}
    </motion.div>
  );
}

interface StepActionsProps {
  children: ReactNode;
  className?: string;
  position?: "sticky" | "fixed";
}

export function StepActions({ children, className, position = "sticky" }: StepActionsProps) {
  const ref = useRef<HTMLDivElement>(null);
  const showScrollBorder = useShowScrollBorder(ref);

  return (
    <ActionBar
      ref={ref}
      placement={position}
      className={cn(
        "z-20 justify-between p-l",
        "backdrop-blur-2xl transition-colors",
        "sm:px-xxl lg:px-[calc(var(--space-xxl)*4/3)]",
        // Comfortable tap targets ending above the home indicator, clear of
        // the screen's rounded corners (24px at least: once Safari folds its
        // toolbar, the bar meets the bottom of the screen).
        "max-sm:px-xl max-sm:pb-[max(calc(env(safe-area-inset-bottom,0px)+--spacing(4)),--spacing(6))]",
        // Above the dashboard's mobile tab bar, which already clears the home indicator.
        "max-sm:[:root:has([data-mobile-tabbar])_&]:pb-l",
        "max-sm:**:data-[slot=button]:h-12 max-sm:**:data-[slot=button]:corner-l in-[.theme-lagon]:max-sm:**:data-[slot=button]:corner-full",
        "max-sm:**:data-[slot=button]:text-body-m max-sm:**:data-[slot=button]:font-heavy",
        showScrollBorder ? "border-border bg-background/70" : "bg-background/70 border-transparent",
        position === "sticky" && "-mx-xl sm:-mx-xxl lg:-mx-[calc(var(--space-xxl)*4/3)]",
        className,
      )}
    >
      {children}
    </ActionBar>
  );
}

function useShowScrollBorder(ref: RefObject<HTMLElement | null>) {
  const [showScrollBorder, setShowScrollBorder] = useState(false);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    const scrollTarget = getScrollTarget(element);
    const scrollElement: HTMLElement | null =
      scrollTarget === window ? null : (scrollTarget as HTMLElement);

    const update = () => {
      const scrollTop = !scrollElement ? window.scrollY : scrollElement.scrollTop;
      const clientHeight = !scrollElement ? window.innerHeight : scrollElement.clientHeight;
      const scrollHeight = !scrollElement
        ? document.documentElement.scrollHeight
        : scrollElement.scrollHeight;
      const canScrollFurther = scrollTop + clientHeight < scrollHeight - 1;

      setShowScrollBorder(canScrollFurther);
    };

    const resizeObserver =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);

    update();
    scrollTarget.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    resizeObserver?.observe(element);

    if (!scrollElement) {
      resizeObserver?.observe(document.documentElement);
      if (document.body) resizeObserver?.observe(document.body);
    } else {
      resizeObserver?.observe(scrollElement);
    }

    return () => {
      scrollTarget.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      resizeObserver?.disconnect();
    };
  }, [ref]);

  return showScrollBorder;
}

function getScrollTarget(element: HTMLElement): Window | HTMLElement {
  let parent = element.parentElement;

  while (parent) {
    const { overflowY } = window.getComputedStyle(parent);

    if (/(auto|scroll|overlay)/.test(overflowY) && parent.scrollHeight > parent.clientHeight) {
      return parent;
    }

    parent = parent.parentElement;
  }

  return window;
}
