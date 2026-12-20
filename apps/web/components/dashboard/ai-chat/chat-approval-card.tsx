"use client";

import { useEffect, useRef, useState } from "react";

import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";

import { Alert, AlertDescription, Badge, Button } from "@louez/ui";
import {
  DescriptionDetails,
  DescriptionItem,
  DescriptionList,
  DescriptionTerm,
} from "@louez/ui/components/description-list";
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
    <div className={cn("max-w-md space-y-l", "my-m corner-l edge-s p-xl", "border-border bg-card")}>
      {/* The badge goes under the title when the card is too narrow for both. */}
      <div className="flex flex-wrap items-start justify-between gap-x-l gap-y-s">
        <p className="grow basis-48 text-body-m font-heavy">{t(`title.${card.tool}`)}</p>
        <AnimatePresence initial={false}>
          {status === "pending" && (
            <motion.span
              key="pending"
              initial={reducedMotion ? false : { opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.92 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
            >
              <Badge variant="pending">{t("status.pending")}</Badge>
            </motion.span>
          )}
        </AnimatePresence>
      </div>

      {(amount !== null || card.bookingNumber) && (
        <DescriptionList
          layout="stacked"
          className="flex-row flex-wrap gap-x-[calc(var(--space-xxl)*4/3)] gap-y-m"
        >
          {amount !== null && Number.isFinite(amount) && (
            <DescriptionItem className="gap-zero">
              <DescriptionTerm className="text-body-s">{t("amount")}</DescriptionTerm>
              <DescriptionDetails className="text-body-xl font-heavy tabular-nums">
                {format.number(amount, { style: "currency", currency })}
              </DescriptionDetails>
            </DescriptionItem>
          )}
          {card.bookingNumber && (
            <DescriptionItem className="min-w-0 gap-zero">
              <DescriptionTerm className="text-body-s">{t("booking")}</DescriptionTerm>
              <DescriptionDetails className="truncate pt-xs font-medium">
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
              </DescriptionDetails>
            </DescriptionItem>
          )}
        </DescriptionList>
      )}

      <p className="text-muted-foreground text-body-s wrap-break-word">
        <bdi>{card.summary}</bdi>
      </p>

      <AnimatePresence mode="wait" initial={false}>
        {status === "pending" ? (
          <motion.div
            key="pending"
            className="space-y-l"
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
            transition={{ duration: 0.15 }}
          >
            {/* The approval page's own warning, word for word. */}
            <Alert variant="warning" role="note">
              <TriangleAlert aria-hidden />
              <AlertDescription>{tStake("money")}</AlertDescription>
            </Alert>
            <div className="flex flex-wrap items-center gap-x-l gap-y-m">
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
              <span className="text-muted-foreground text-body-s">{tChat("opensInNewTab")}</span>
            </div>
            {card.expiresAt && (
              <p className="text-muted-foreground inline-flex items-center gap-xs text-body-s">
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
            className="flex flex-wrap items-center justify-between gap-m"
            initial={reducedMotion ? false : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
          >
            <p
              role="status"
              className={cn(
                "inline-flex items-center gap-s text-body-m",
                status === "completed" && "text-reservation-confirmed-text font-medium",
              )}
            >
              {done && <DrawnCheck animate={!reducedMotion} />}
              {t(`status.${status}`)}
            </p>
            {status === "approved" && !continued && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => onContinue(card, { manual: true })}
              >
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
