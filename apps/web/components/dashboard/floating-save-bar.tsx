"use client";

import { type CSSProperties, useCallback, useEffect, useRef } from "react";

import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";
import {
  ActionBar,
  ActionBarActions,
  ActionBarSeparator,
  ActionBarSpacer,
  ActionBarStatus,
} from "@louez/ui/components/action-bar";
import { Kbd } from "@louez/ui/components/kbd";
import { cn } from "@louez/utils";

import { useKeyboardHotkey } from "@/components/shared/keyboard-shortcuts-provider";
import { useLeaveGuard } from "@/hooks/use-leave-guard";
import { setSaveBarVisible } from "@/hooks/use-save-bar";
import { isDemoPath } from "@/lib/landing-demos/policy";

interface FloatingSaveBarProps {
  /** Whether the form has unsaved changes */
  isDirty: boolean;
  /**
   * How many settings differ from the saved ones, for "2 unsaved changes"
   * (useUnsavedChanges). Left out: the bar just says "Unsaved changes".
   */
  changeCount?: number;
  /** Whether the form is currently submitting */
  isLoading: boolean;
  /** Callback to reset the form to its initial state */
  onReset: () => void;
  /** Optional callback for forms without a wrapping <form> element */
  onSubmit?: () => void;
  /** Optional form ID for external submit button */
  formId?: string;
  /** Optional additional className */
  className?: string;
  /**
   * Leaves room under the form so the bar never covers its last field. Off
   * when the form is not the end of the page (a card among others).
   */
  reserveSpace?: boolean;
}

/**
 * A floating save bar that appears at the bottom of the screen when there are unsaved changes.
 * Cancel and Save, each with its key (Esc, ⌘S), on a compact ink pill that
 * slides up.
 *
 * ⌘S saves from anywhere, a field included (DashboardSaveShortcut). Esc
 * cancels when nothing else wants it: not while typing in a field (it would
 * throw the typing away), not while a dialog, menu or popover is open (Esc
 * closes that first).
 *
 * While it shows, leaving the page asks first (useLeaveGuard): closing or
 * reloading the tab through the browser's dialog, a link inside the app
 * (menu, breadcrumb…) through the online store editor's question. A page
 * that keeps its own guard gets a single question: the first listener to
 * stop the click wins. A landing demo (louez.io, in a frame) plays settings
 * forms dirty on its own: it never asks there.
 *
 * Usage with React Hook Form (inside <Form>):
 * ```tsx
 * <FloatingSaveBar
 *   isDirty={form.formState.isDirty}
 *   isLoading={isPending}
 *   onReset={() => form.reset()}
 * />
 * ```
 *
 * Usage with useState (outside form or with onSubmit):
 * ```tsx
 * <FloatingSaveBar
 *   isDirty={isDirty}
 *   isLoading={isLoading}
 *   onReset={handleReset}
 *   onSubmit={handleSubmit}
 * />
 * ```
 */
export function FloatingSaveBar({
  isDirty,
  changeCount,
  isLoading,
  onReset,
  onSubmit,
  formId,
  className,
  reserveSpace = true,
}: FloatingSaveBarProps) {
  const t = useTranslations("common");
  const saveShortcut = useKeyboardHotkey("save");
  const inLandingDemo = isDemoPath(usePathname() ?? "");
  // « Enregistrer et quitter » presses this bar's own Save (as ⌘S does), so it
  // goes through whatever the form does on save, its validation included.
  const saveButtonRef = useRef<HTMLButtonElement>(null);
  const stateRef = useRef({ isDirty, isLoading });
  stateRef.current = { isDirty, isLoading };
  const saveThenSettle = useCallback(() => {
    const button = saveButtonRef.current;
    if (!button) return Promise.resolve(false);
    button.click();
    return waitForSave(() => stateRef.current);
  }, []);
  const { dialog: leaveDialog } = useLeaveGuard(isDirty && !inLandingDemo, {
    onSave: saveThenSettle,
  });

  // Esc cancels, read through a ref so the listener is set once per open bar.
  const cancelRef = useRef(onReset);
  useEffect(() => {
    cancelRef.current = onReset;
  });
  useEffect(() => {
    if (!isDirty || isLoading || inLandingDemo) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      if (isTypingTarget(event.target) || hasOpenOverlay()) return;
      event.preventDefault();
      cancelRef.current();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isDirty, isLoading, inLandingDemo]);

  // Let other bottom-fixed UI (the PWA install banner) yield while the save bar
  // can be on screen, so it never covers the Save/Cancel actions.
  useEffect(() => {
    setSaveBarVisible(isDirty);
    return () => setSaveBarVisible(false);
  }, [isDirty]);

  return (
    <>
      <ActionBar
        placement="floating"
        tone="inverse"
        open={isDirty}
        role="status"
        aria-live="polite"
        aria-atomic="true"
        // Above the phone's tab bar, when there is one.
        style={{ "--action-bar-offset": "var(--dashboard-tabbar-h, 0px)" } as CSSProperties}
        className={className}
      >
        {/* A phone has no room for the pill: the status takes its own line and the
            two actions share the width below it. */}
        <ActionBarStatus className="px-xs sm:pe-zero">
          {changeCount ? t("unsavedChangesCount", { count: changeCount }) : t("unsavedChanges")}
        </ActionBarStatus>

        <ActionBarSeparator />

        <ActionBarActions>
          <Button
            type="button"
            variant="outline"
            size="sm"
            touch
            onClick={onReset}
            disabled={isLoading}
            className={cn(
              "border-primary-foreground/25 bg-transparent text-primary-foreground/80 hover:border-primary-foreground/40 hover:bg-primary-foreground/10 hover:text-primary-foreground",
              "dark:border-primary-foreground/25 dark:bg-transparent dark:hover:bg-primary-foreground/10",
              // The back office's outline is a white pill with no border:
              // on the ink bar it keeps the stroke and lets the ink through.
              "in-[.theme-lagon]:edge-s in-[.theme-lagon]:bg-transparent in-[.theme-lagon]:hover:bg-primary-foreground/10 in-[.theme-lagon]:active:bg-primary-foreground/10 in-[.theme-lagon]:dark:bg-transparent in-[.theme-lagon]:dark:hover:bg-primary-foreground/10",
            )}
          >
            {t("cancel")}
            <Kbd className="hidden border-primary-foreground/20 bg-primary-foreground/10 text-primary-foreground/70 sm:inline-flex">
              Esc
            </Kbd>
          </Button>
          {/* The bar is the ink itself: the main action is its inverse (a
              light pill, an ink label), so it never melts into it. */}
          <Button
            ref={saveButtonRef}
            type={onSubmit || formId ? "button" : "submit"}
            variant="inverse"
            size="sm"
            touch
            form={formId}
            isPending={isLoading}
            // Nothing to save, nothing for ⌘S to submit: the hidden bar stays in
            // the page, and an enabled submit button would let the shortcut
            // send an untouched form (it then falls through to the browser).
            disabled={!isDirty}
            data-keyboard-shortcut-save={isDirty ? "" : undefined}
            onClick={onSubmit}
          >
            {t("save")}
            <Kbd className="hidden sm:inline-flex">{saveShortcut.label}</Kbd>
          </Button>
        </ActionBarActions>
      </ActionBar>

      {/* Room under the form, so the bar never covers its last field. */}
      <ActionBarSpacer active={isDirty && reserveSpace} />

      {leaveDialog}
    </>
  );
}

/**
 * Waits for a save the bar's button started. Kept: the form is no longer dirty
 * (it took what was saved as its baseline). Not kept: the save ran and the
 * form is still dirty (a refused request), or it never started (a field
 * failed validation and the form stopped before saving).
 */
function waitForSave(read: () => { isDirty: boolean; isLoading: boolean }): Promise<boolean> {
  const startedBefore = performance.now();
  let started = false;
  return new Promise((resolve) => {
    const check = () => {
      const { isDirty, isLoading } = read();
      if (!isDirty) return resolve(true);
      if (isLoading) started = true;
      else if (started || performance.now() - startedBefore > 1500) return resolve(false);
      window.setTimeout(check, 50);
    };
    window.setTimeout(check, 50);
  });
}

/** A field where Esc belongs to the typing: a text input, a text area, an editor. */
function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target instanceof HTMLTextAreaElement) return true;
  if (target instanceof HTMLSelectElement) return true;
  if (target instanceof HTMLInputElement) {
    return !["button", "checkbox", "radio", "range", "reset", "submit", "color", "file"].includes(
      target.type,
    );
  }
  return target.getAttribute("role") === "combobox" || target.getAttribute("role") === "textbox";
}

/** The popups Esc closes (a tooltip or a toast is not one: Esc still cancels over them). */
const OVERLAY_POPUPS = [
  "autocomplete-popup",
  "combobox-popup",
  "command-dialog-popup",
  "dialog-popup",
  "drawer-popup",
  "menu-popup",
  "popover-popup",
  "select-popup",
  "sheet-popup",
];

/** A dialog, menu, listbox or popover on screen: Esc closes it, not the form's changes. */
function hasOpenOverlay(): boolean {
  return Boolean(
    document.querySelector(
      [
        '[role="dialog"]:not([hidden])',
        '[role="alertdialog"]:not([hidden])',
        '[role="menu"]:not([hidden])',
        '[role="listbox"]:not([hidden])',
        ...OVERLAY_POPUPS.map((slot) => `[data-slot="${slot}"]`),
      ].join(", "),
    ),
  );
}
