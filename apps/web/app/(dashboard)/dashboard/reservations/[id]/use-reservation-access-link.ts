"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";

import { toastManager } from "@louez/ui";
import { useCopyToClipboard } from "@louez/ui/hooks/use-copy-to-clipboard";

import { generateAccessUrl } from "@/app/(dashboard)/dashboard/reservations/actions";
import { reservationAnalyticsActions } from "@/lib/product-analytics/analytics-events";
import {
  captureReservationActionFailed,
  captureReservationActionStarted,
  captureReservationActionSucceeded,
} from "@/lib/product-analytics/reservation-analytics-client";
import { hasNativeBridge } from "@/lib/native/bridge";
import { openExternal } from "@/lib/native/capabilities";

/**
 * The customer's own page of the reservation, from the dashboard: opened as
 * they see it, or its link copied (the quote's link too). Both sign the
 * customer in, through a link made on demand.
 */
export const useReservationAccessLink = (reservationId: string, status: string) => {
  const t = useTranslations("dashboard.reservations");
  const { copy, copied } = useCopyToClipboard();
  const [isGeneratingLink, setIsGeneratingLink] = useState(false);
  // One link at a time: a second click while one is made asks for nothing more.
  const inFlight = useRef(false);

  const generate = async (
    action:
      | typeof reservationAnalyticsActions.copyAccessLink
      | typeof reservationAnalyticsActions.viewAsCustomer,
    startedAt: number,
  ) => {
    inFlight.current = true;
    setIsGeneratingLink(true);
    try {
      const result = await generateAccessUrl(reservationId);
      if ("error" in result) {
        captureReservationActionFailed({
          reservationId,
          reservationStatus: status,
          action,
          startedAt,
          errorCode: result.error,
        });
        toastManager.add({ title: t("accessLink.sendError"), type: "error" });
        return null;
      }
      return result.url;
    } catch (error) {
      captureReservationActionFailed({
        reservationId,
        reservationStatus: status,
        action,
        startedAt,
        error,
      });
      toastManager.add({ title: t("accessLink.sendError"), type: "error" });
      return null;
    } finally {
      inFlight.current = false;
      setIsGeneratingLink(false);
    }
  };

  const viewAsCustomer = async () => {
    if (inFlight.current) return;
    const action = reservationAnalyticsActions.viewAsCustomer;
    const startedAt = captureReservationActionStarted({
      reservationId,
      reservationStatus: status,
      action,
    });
    // The tab opens during the click: one opened once the link arrives, after an
    // await, is blocked as a popup (iOS Safari, some Chrome settings). Not with
    // `noopener`, which would leave no handle to send it to the link.
    // Inside the Louez app no blank tab: the page opens in its browser once known.
    const inApp = hasNativeBridge();
    const openedWindow = inApp ? null : window.open("about:blank", "_blank");
    const url = await generate(action, startedAt);
    if (!url) {
      openedWindow?.close();
      return;
    }

    if (inApp) {
      void openExternal(url);
      captureReservationActionSucceeded({
        reservationId,
        reservationStatus: status,
        action,
        startedAt,
      });
      return;
    }

    if (openedWindow) {
      // The storefront gets no handle on the dashboard, as `noopener` would give.
      openedWindow.opener = null;
      openedWindow.location.href = url;
      captureReservationActionSucceeded({
        reservationId,
        reservationStatus: status,
        action,
        startedAt,
      });
      return;
    }

    // Still blocked: a click on the toast's button opens it, a gesture of its own.
    captureReservationActionFailed({
      reservationId,
      reservationStatus: status,
      action,
      startedAt,
      errorCode: "popup_blocked",
    });
    toastManager.add({
      title: t("accessLink.popupBlocked"),
      type: "warning",
      // Long enough to find the button, which the person did not expect.
      timeout: 15_000,
      actionProps: {
        children: t("accessLink.openPage"),
        onClick: () => {
          const reopened = window.open(url, "_blank", "noopener,noreferrer");
          // `noopener` returns null even when the tab opened: only a throw says otherwise.
          captureReservationActionSucceeded({
            reservationId,
            reservationStatus: status,
            action,
            startedAt,
            properties: { recovered_from: "popup_blocked", reopened: reopened !== null },
          });
        },
      },
    });
  };

  const copyLink = async () => {
    if (inFlight.current) return;
    const action = reservationAnalyticsActions.copyAccessLink;
    const startedAt = captureReservationActionStarted({
      reservationId,
      reservationStatus: status,
      action,
    });
    const url = await generate(action, startedAt);
    if (!url) return;

    if (await copy(url)) {
      toastManager.add({ title: t("linkCopied"), type: "success" });
      captureReservationActionSucceeded({
        reservationId,
        reservationStatus: status,
        action,
        startedAt,
      });
    } else {
      captureReservationActionFailed({
        reservationId,
        reservationStatus: status,
        action,
        startedAt,
        errorCode: "clipboard_failed",
      });
      // The payment request's own wording for the same failure.
      toastManager.add({ title: t("requestPaymentModal.copyFailed"), type: "error" });
    }
  };

  return { viewAsCustomer, copyLink, copied, isGeneratingLink };
};
