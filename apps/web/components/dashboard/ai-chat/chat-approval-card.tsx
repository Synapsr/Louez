"use client";

import { useEffect, useRef, useState } from "react";

import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";

import { Badge, Button } from "@louez/ui";
import { ClockIcon, ExternalLinkIcon } from "@louez/ui/icons";
import { cn } from "@louez/utils";

import { useStore } from "@/contexts/store-context";
import {
  APPROVAL_CARD_POLL_MS,
  approvalCardState,
  approvalCardWaits,
  createFocusRead,
  approvalPagePath,
  type ApprovalCard,
} from "@/lib/ai/approval-card";
import { orpc } from "@/lib/orpc/react";

interface ChatApprovalCardProps {
  card: ApprovalCard;
  /** Sends the turn that lets the assistant carry out what the person approved (`continueApproval`). */
  onContinue: (card: ApprovalCard, options?: { manual?: boolean }) => void;
  /** That turn already left: "Continue" would only send it again. */
  continued: boolean;
}

/**
 * A payment the assistant prepared, waiting for the person: what it is, in
 * a glance (the summary Louez stored, the amount, the booking), and one
 * button to the approval's page, in a new tab, where they decide with
 * everything Louez checked. The card decides nothing. It reads where the
 * request stands with the person's own session (`handoffs.get`) at most
 * every `APPROVAL_CARD_POLL_MS` while it waits, the tab coming back to the
 * front included; a passing failure keeps what it last read and reads again
 * at that interval, and one for good stops it (`unavailable`). Once
 * approved, the chat goes on by itself (`onContinue`); "Continue" shows only
 * if that turn could not leave. It speaks as the approval page does (the
 * amount in the store's currency, the stake, the new tab said aloud), and a
 * change of status eases in, the check drawing itself: no mascot here, it
 * never stands on a decision about money.
 */
export const ChatApprovalCard = ({ card, onContinue, continued }: ChatApprovalCardProps) => {
  const t = useTranslations("dashboard.aiChat.approval");
  const tChat = useTranslations("dashboard.aiChat");
  const tStake = useTranslations("handoff.operation_approval.stake");
  const format = useFormatter();
  const { currency } = useStore();
  const reducedMotion = useReducedMotion();
  const { data, error, dataUpdatedAt, errorUpdatedAt, refetch } = useQuery(
    orpc.dashboard.handoffs.get.queryOptions({
      input: { id: card.approvalId },
      // The tab's return is read below, no more often than the interval.
      refetchOnWindowFocus: false,
      refetchInterval: (query) =>
        approvalCardWaits(approvalCardState(query.state)) ? APPROVAL_CARD_POLL_MS : false,
      retry: false,
    }),
  );
  const status = approvalCardState({ data, error });
  const waits = approvalCardWaits(status);
  const lastReadAt = useRef(0);
  lastReadAt.current = Math.max(dataUpdatedAt, errorUpdatedAt);
  const refetchRef = useRef(refetch);
  refetchRef.current = refetch;
  // One read at a time on the tab's return, gated when it starts; a read in
  // flight is reused, never cancelled and started again.
  const [focusRead] = useState(() =>
    createFocusRead({
      now: Date.now,
      lastReadAt: () => lastReadAt.current,
      read: () => refetchRef.current({ cancelRefetch: false }),
    }),
  );

  useEffect(() => {
    if (!waits) return;
    const onReturn = () => {
      if (document.visibilityState === "visible") void focusRead();
    };
    window.addEventListener("focus", onReturn);
    document.addEventListener("visibilitychange", onReturn);
    return () => {
      window.removeEventListener("focus", onReturn);
      document.removeEventListener("visibilitychange", onReturn);
    };
  }, [waits, focusRead]);

  useEffect(() => {
    if (status === "approved") onContinue(card);
  }, [status, card, onContinue]);

  const amount = card.amount === null ? null : Number(card.amount);
  const reservationId =
    typeof card.arguments.reservationId === "string" ? card.arguments.reservationId : null;
  const done = status === "approved" || status === "completed";

  return (
    <div className="border-border bg-card my-2 max-w-md space-y-3 rounded-xl border p-4">
      {/* The badge goes under the title when the card is too narrow for both. */}
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
        <p className="grow basis-48 text-sm font-semibold">{t(`title.${card.tool}`)}</p>
        <AnimatePresence initial={false}>
          {status === "pending" && (
            <motion.span
              key="pending"
              initial={reducedMotion ? false : { opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.92 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
            >
              <Badge variant="pending">
                {t("status.pending")}
              </Badge>
            </motion.span>
          )}
        </AnimatePresence>
      </div>

      {(amount !== null || card.bookingNumber) && (
        <dl className="flex flex-wrap gap-x-8 gap-y-2">
          {amount !== null && Number.isFinite(amount) && (
            <div>
              <dt className="text-muted-foreground text-xs">{t("amount")}</dt>
              <dd className="text-xl font-semibold tabular-nums">
                {format.number(amount, { style: "currency", currency })}
              </dd>
            </div>
          )}
          {card.bookingNumber && (
            <div className="min-w-0">
              <dt className="text-muted-foreground text-xs">{t("booking")}</dt>
              <dd className="truncate pt-1 text-sm font-medium">
                {reservationId ? (
                  <Link
                    href={`/dashboard/reservations/${encodeURIComponent(reservationId)}`}
                    className="decoration-muted-foreground/40 hover:decoration-foreground underline underline-offset-2"
                  >
                    <bdi>#{card.bookingNumber.replace(/^#/, "")}</bdi>
                  </Link>
                ) : (
                  <bdi>#{card.bookingNumber.replace(/^#/, "")}</bdi>
                )}
              </dd>
            </div>
          )}
        </dl>
      )}

      <p className="text-muted-foreground text-xs wrap-break-word">
        <bdi>{card.summary}</bdi>
      </p>

      <AnimatePresence mode="wait" initial={false}>
        {status === "pending" ? (
          <motion.div
            key="pending"
            className="space-y-3"
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
            transition={{ duration: 0.15 }}
          >
            {/* The approval page's own warning, word for word. */}
            <p className="bg-warning/8 flex items-start gap-2 rounded-lg px-3 py-2 text-xs">
              <TriangleAlert aria-hidden className="text-badge-warning-foreground mt-px size-3.5 shrink-0" />
              {tStake("money")}
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <Button
                render={
                  <a
                    href={approvalPagePath(card.approvalId)}
                    target="_blank"
                    rel="noopener noreferrer"
                  />
                }
              >
                {t("open")}
                <ExternalLinkIcon data-slot="icon" />
              </Button>
              <span className="text-muted-foreground text-xs">{tChat("opensInNewTab")}</span>
            </div>
            {card.expiresAt && (
              <p className="text-muted-foreground inline-flex items-center gap-1 text-xs">
                <ClockIcon aria-hidden className="size-3.5" />
                {t("expires", {
                  when: format.dateTime(card.expiresAt, {
                    dateStyle: "short",
                    timeStyle: "short",
                  }),
                })}
              </p>
            )}
          </motion.div>
        ) : (
          <motion.div
            key={status}
            className="flex flex-wrap items-center justify-between gap-2"
            initial={reducedMotion ? false : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
          >
            <p
              role="status"
              className={cn(
                "inline-flex items-center gap-1.5 text-sm",
                status === "completed" && "text-badge-success-foreground font-medium",
              )}
            >
              {done && <DrawnCheck animate={!reducedMotion} />}
              {t(`status.${status}`)}
            </p>
            {status === "approved" && !continued && (
              <Button variant="outline" size="sm" onClick={() => onContinue(card, { manual: true })}>
                {t("continue")}
              </Button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

/** A check that draws itself once, when the request is approved or done. */
const DrawnCheck = ({ animate }: { animate: boolean }) => (
  <svg
    aria-hidden
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2.5}
    strokeLinecap="round"
    strokeLinejoin="round"
    className="size-4 shrink-0"
  >
    <motion.path
      d="M5 12.5l4.5 4.5L19 7.5"
      initial={animate ? { pathLength: 0 } : false}
      animate={{ pathLength: 1 }}
      transition={{ duration: 0.4, ease: "easeOut", delay: 0.1 }}
    />
  </svg>
);
