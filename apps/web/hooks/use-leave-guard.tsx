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
  AlertDialogIcon,
  AlertDialogPopup,
  AlertDialogTitle,
  Button,
} from "@louez/ui";
import { TriangleAlertIcon } from "@louez/ui/icons";

import { isEditorInteraction } from "@/graphical/interaction-boundary";

/**
 * Keeps what was typed from vanishing. While `isDirty`:
 * - closing or reloading the tab asks through the browser's own dialog;
 * - a click on a link inside the app (sidebar, breadcrumb, back arrow…)
 *   asks in the app before it navigates;
 * - `guard(proceed)` asks before any other way out the page owns (an
 *   « Annuler » button, `router.back()`, closing a sheet or dialog).
 *
 * Render `dialog` once in the page. The question reuses the online store
 * editor's: « Modifications non enregistrées » / « Quitter sans enregistrer ? ».
 */
export function useLeaveGuard(isDirty: boolean): {
  guard: (proceed: () => void) => void;
  dialog: ReactNode;
} {
  const t = useTranslations();
  const router = useRouter();
  const [pending, setPending] = useState<(() => void) | null>(null);
  const dirtyRef = useRef(isDirty);
  dirtyRef.current = isDirty;

  useEffect(() => {
    if (!isDirty) return;

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };

    // Capture phase, on the document: runs before Next's <Link> handler (on
    // the React root), so stopping here keeps the navigation from starting.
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
      setPending(() => () => router.push(href));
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

  const dialog = (
    <AlertDialog open={pending !== null} onOpenChange={(open) => !open && setPending(null)}>
      <AlertDialogPopup>
        <AlertDialogHeader>
          <AlertDialogIcon tone="warning">
            <TriangleAlertIcon />
          </AlertDialogIcon>
          <AlertDialogTitle>{t("common.unsavedChanges")}</AlertDialogTitle>
          <AlertDialogDescription>{t("dashboard.onlineStore.leaveConfirm")}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter variant="stacked">
          <AlertDialogClose render={<Button variant="ghost" size="lg" />}>
            {t("common.cancel")}
          </AlertDialogClose>
          <Button
            variant="destructive"
            size="xl"
            onClick={() => {
              const proceed = pending;
              setPending(null);
              // The dirty flag is about to be left behind: let the way out
              // through without asking again.
              dirtyRef.current = false;
              proceed?.();
            }}
          >
            {t("common.confirm")}
          </Button>
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  );

  return { guard, dialog };
}
