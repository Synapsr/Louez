"use client";

import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
  Button,
} from "@louez/ui";

import { notePageMotionTap } from "@/components/native/use-native-page-motion";
import { isEditorInteraction } from "@/graphical/interaction-boundary";

/**
 * Keeps what was typed from vanishing. While `isDirty`:
 * - closing or reloading the tab asks through the browser's own dialog;
 * - a click on a link inside the app (sidebar, breadcrumb, back arrow…)
 *   asks in the app before it navigates;
 * - `guard(proceed)` asks before any other way out the page owns (an
 *   « Annuler » button, `router.back()`, closing a sheet or dialog).
 *
 * Render `dialog` once in the page. It is a compact question, read from the
 * start: « Modifications non enregistrées », what leaving loses, then
 * « Continuer » at the start of the footer and the ways out at the end:
 * « Quitter sans enregistrer » and, when the page passes `onSave`,
 * « Enregistrer et quitter ». Esc stays; Enter takes the safe default (save
 * and leave when offered, stay otherwise).
 *
 * `onSave` saves the page and resolves `true` once what was typed is kept:
 * the way out then goes on. Any other answer (an invalid field, a failed
 * request) closes the question and leaves the page where it is, its error
 * on screen.
 */
export function useLeaveGuard(
  isDirty: boolean,
  { onSave }: { onSave?: () => Promise<boolean> } = {},
): {
  guard: (proceed: () => void) => void;
  dialog: ReactNode;
} {
  const t = useTranslations();
  const router = useRouter();
  const [pending, setPending] = useState<(() => void) | null>(null);
  const [saving, setSaving] = useState(false);
  const pendingRef = useRef(pending);
  pendingRef.current = pending;
  const dirtyRef = useRef(isDirty);
  dirtyRef.current = isDirty;
  const defaultActionRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isDirty) return;

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };

    // Capture phase, on the document: runs before Next's <Link> handler (on
    // the React root), so stopping here keeps the navigation from starting,
    // and the app's page motion (on <html>) from noting the tap.
    const handleClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (isEditorInteraction(event)) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element | null)?.closest?.("a[href]");
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if (anchor.target && anchor.target !== "_self") return;
      if (anchor.hasAttribute("download") || anchor.dataset.leaveGuard === "off") return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      // Same page, another fragment (tabs, anchors): nothing is left.
      if (url.pathname === window.location.pathname && url.search === window.location.search) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      const href = `${url.pathname}${url.search}${url.hash}`;
      setPending(() => () => {
        // In the app, the page slides in as the link's tap would have made it.
        notePageMotionTap(anchor);
        router.push(href);
      });
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    document.addEventListener("click", handleClick, true);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      document.removeEventListener("click", handleClick, true);
    };
  }, [isDirty, router]);

  const guard = useCallback((proceed: () => void) => {
    if (!dirtyRef.current) {
      proceed();
      return;
    }
    setPending(() => proceed);
  }, []);

  const leave = (proceed: (() => void) | null) => {
    setPending(null);
    // The dirty flag is about to be left behind: let the way out through
    // without asking again.
    dirtyRef.current = false;
    proceed?.();
  };

  const saveAndLeave = async () => {
    if (!onSave) return;
    const proceed = pending;
    setSaving(true);
    let saved = false;
    try {
      saved = await onSave();
    } catch {
      saved = false;
    }
    setSaving(false);
    // Esc during the save answered « stay »: the page keeps its place.
    if (pendingRef.current !== proceed) return;
    if (saved) {
      leave(proceed);
    } else {
      setPending(null);
    }
  };

  const dialog = (
    <AlertDialog
      open={pending !== null}
      onOpenChange={(open) => {
        if (!open) setPending(null);
      }}
    >
      <AlertDialogPopup initialFocus={defaultActionRef}>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("common.unsavedChanges")}</AlertDialogTitle>
          <AlertDialogDescription>
            {t("common.unsavedChangesLeaveDescription")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {/* Three answers in a row: a long language wraps them rather than
            pushing « Continuer » out of the dialog. */}
        <AlertDialogFooter variant="stacked" className="sm:flex-wrap">
          <AlertDialogClose
            ref={onSave ? undefined : defaultActionRef}
            disabled={saving}
            render={<Button variant="ghost" />}
          >
            {t("common.keepEditing")}
          </AlertDialogClose>
          <Button variant="destructive" disabled={saving} onClick={() => leave(pending)}>
            {t("common.leaveWithoutSaving")}
          </Button>
          {onSave ? (
            <Button ref={defaultActionRef} isPending={saving} onClick={saveAndLeave}>
              {t("common.saveAndLeave")}
            </Button>
          ) : null}
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  );

  return { guard, dialog };
}
