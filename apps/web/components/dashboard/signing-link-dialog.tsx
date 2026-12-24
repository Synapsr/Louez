"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import type { CreateSigningLinkOutput, SigningLinkView } from "@louez/api/contracts/signing";
import type { SignedDocumentType } from "@louez/db/schema";
import {
  Button,
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  Popover,
  PopoverDescription,
  PopoverPopup,
  PopoverTrigger,
  Skeleton,
  toastManager,
} from "@louez/ui";
import { CopyField } from "@louez/ui/components/copy-field";
import { HelpCircleIcon, OpenInNewIcon } from "@louez/ui/icons";

import { useTickingNow } from "@/hooks/use-ticking-now";
import { apiErrorText } from "@/lib/orpc/errors";
import { invalidateReservationAll } from "@/lib/orpc/invalidation";
import { reservationsMutations, reservationsQueries } from "@/lib/queries/reservations.queries";

import { useSigningLinkQrCode } from "./use-signing-link-qr-code";
import { remainingOf } from "./util.signing-link-countdown";

const POLL_MS = 2_000;

interface SigningLinkDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  reservationId: string;
  documentType: SignedDocumentType;
  /** Once the customer signed through the link. */
  onSigned?: () => void;
}

/**
 * A document for the customer to sign on their own: a single-use link, valid a
 * few minutes, as a QR code to scan, an address to copy, or the page opened on
 * this very device, signed in or not, to hand over. The link's page holds no
 * session of the store's; this dialog follows it until it is signed, revoked or
 * expired.
 */
export const SigningLinkDialog = ({
  open,
  onOpenChange,
  reservationId,
  documentType,
  onSigned,
}: SigningLinkDialogProps) => {
  const t = useTranslations("dashboard.signingLink");
  const tErrors = useTranslations("errors");
  const queryClient = useQueryClient();
  const [created, setCreated] = useState<CreateSigningLinkOutput | null>(null);

  const createMutation = useMutation(reservationsMutations.createSigningLink());
  const revokeMutation = useMutation(reservationsMutations.revokeSigningLink());

  const create = () => {
    setCreated(null);
    createMutation.mutate(
      { id: reservationId, documentType },
      { onSuccess: (link) => setCreated(link) },
    );
  };

  // One link each time the dialog opens: opening it again replaces the last one.
  const requested = useRef(false);
  useEffect(() => {
    if (!open) {
      requested.current = false;
      return;
    }
    if (requested.current) return;
    requested.current = true;
    create();
    // Once per opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const followed = useQuery({
    ...reservationsQueries.signingLink(reservationId, created?.id ?? ""),
    enabled: open && created !== null,
    refetchInterval: (query) =>
      (query.state.data?.status ?? "active") === "active" ? POLL_MS : false,
  });
  const link: SigningLinkView | null =
    followed.data && followed.data.id === created?.id ? followed.data : created;

  const now = useTickingNow(open && link?.status === "active");
  const status =
    link && link.status === "active" && link.expiresAt.getTime() <= now ? "expired" : link?.status;
  const qrCode = useSigningLinkQrCode(status === "active" ? (created?.url ?? null) : null);

  // Signed: the reservation reads its new state, the dialog closes.
  const signedRef = useRef<string | null>(null);
  useEffect(() => {
    if (status !== "used" || !link || signedRef.current === link.id) return;
    signedRef.current = link.id;
    toastManager.add({ title: t("signed"), type: "success" });
    void invalidateReservationAll(queryClient, reservationId);
    onSigned?.();
    onOpenChange(false);
  }, [status, link, onOpenChange, onSigned, queryClient, reservationId, t]);

  const revoke = () => {
    if (!link) return;
    revokeMutation.mutate(
      { id: reservationId, linkId: link.id },
      {
        onSuccess: () => {
          toastManager.add({ title: t("revoked"), type: "success" });
          onOpenChange(false);
        },
        onError: (error) =>
          toastManager.add({ title: apiErrorText(error, tErrors), type: "error" }),
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-sm">
        <DialogHeader>
          <div className="flex items-center gap-s">
            <DialogTitle>{t(`title.${documentType}`)}</DialogTitle>
            <Popover>
              <PopoverTrigger
                render={<Button variant="ghost" size="icon-sm" aria-label={t("helpLabel")} />}
              >
                <HelpCircleIcon />
              </PopoverTrigger>
              <PopoverPopup className="max-w-xs">
                <PopoverDescription>{t("help")}</PopoverDescription>
              </PopoverPopup>
            </Popover>
          </div>
        </DialogHeader>

        <DialogPanel>
          {createMutation.isError ? (
            <div className="space-y-l text-center">
              <p className="text-body-m text-muted-foreground">
                {apiErrorText(createMutation.error, tErrors)}
              </p>
              <Button variant="outline" onClick={create}>
                {t("retry")}
              </Button>
            </div>
          ) : status === "expired" || status === "revoked" ? (
            <div className="space-y-l text-center">
              <p className="text-body-m text-muted-foreground">{t(`closed.${status}`)}</p>
              <Button variant="outline" onClick={create} isPending={createMutation.isPending}>
                {t("renew")}
              </Button>
            </div>
          ) : (
            <div className="space-y-l">
              <div className="mx-auto aspect-square w-full max-w-60 overflow-hidden corner-l bg-white p-l shadow-hairline">
                {qrCode ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={qrCode} alt={t("qrAlt")} className="size-full" />
                ) : (
                  <Skeleton className="size-full" />
                )}
              </div>
              <p
                className="text-center text-body-s text-muted-foreground tabular-nums"
                aria-live="off"
              >
                {link ? t("expiresIn", { time: remainingOf(link.expiresAt, now) }) : "\u00a0"}
              </p>
              {created ? (
                <CopyField
                  value={created.url}
                  copyLabel={t("copy")}
                  copiedLabel={t("copied")}
                  aria-label={t("linkLabel")}
                />
              ) : (
                <Skeleton className="h-9 w-full corner-full" />
              )}
            </div>
          )}
        </DialogPanel>

        {status === "active" && created && (
          <DialogFooter>
            <Button variant="ghost" onClick={revoke} isPending={revokeMutation.isPending}>
              {t("revoke")}
            </Button>
            <Button
              variant="outline"
              render={<a href={created.url} target="_blank" rel="noreferrer" />}
            >
              <OpenInNewIcon data-slot="icon" />
              {t("open")}
            </Button>
          </DialogFooter>
        )}
      </DialogPopup>
    </Dialog>
  );
};
