"use client";

import { useEffect, useRef, useState } from "react";

import Link from "next/link";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { log } from "evlog/next/client";
import { Archive, ArchiveRestore, ArrowLeft, Link2, MoreHorizontal, RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";

import type { PartnerStatementView } from "@louez/api/contracts/partners";
import {
  Alert,
  AlertDescription,
  Badge,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  toastManager,
} from "@louez/ui";

import { useStoreHasPermission } from "@/contexts/store-context";
import { apiErrorKey } from "@/lib/orpc/errors";
import { partnerLinkUrl } from "@/lib/partners/util.partner-link";
import { partnersMutations, partnersQueries } from "@/lib/queries/partners.queries";

import { PartnerFormDialog } from "./partner-form-dialog";
import { PartnerLinkCard } from "./partner-link-card";
import { PartnerStatementCard } from "./partner-statement-card";
import { PartnerTermsCard } from "./partner-terms-card";
import { PartnersReadOnlyNotice } from "./partners-read-only-notice";
import { usePartnersAnalytics } from "./use-partners-analytics";
import { formatPartnerRule } from "./util.partner-rule";

interface PartnerDetailProps {
  storeId: string;
  storeName: string;
  storeUrl: string;
  /** The store's colour and logo, for the partner's poster. */
  accentColor: string | null;
  logoUrl: string | null;
  initialStatement: PartnerStatementView;
}

/**
 * A partner's page, by what the store needs first: what is left to pay this
 * month and the reservations behind it; beside them, the commission agreed
 * and the partner's link with its kit (QR poster, e-mail, WhatsApp). Editing
 * sits with its terms; its space's link (copy, change) and archiving are in
 * the menu.
 */
export const PartnerDetail = ({
  storeId,
  storeName,
  storeUrl,
  initialStatement,
  accentColor,
  logoUrl,
}: PartnerDetailProps) => {
  const t = useTranslations("dashboard.partners");
  const tErrors = useTranslations("errors");
  const queryClient = useQueryClient();
  const analytics = usePartnersAnalytics(storeId);
  const canManage = useStoreHasPermission("manage_settings");
  const partnerId = initialStatement.partner.id;
  const [month, setMonth] = useState(initialStatement.month);
  const [editing, setEditing] = useState(false);

  const { data: list } = useQuery(partnersQueries.list());
  const { data: statement } = useQuery({
    ...partnersQueries.statement(partnerId, month),
    initialData: month === initialStatement.month ? initialStatement : undefined,
    placeholderData: keepPreviousData,
  });
  const view = statement ?? initialStatement;
  const { partner, currency } = view;

  const tracked = useRef(false);
  useEffect(() => {
    if (tracked.current) return;
    tracked.current = true;
    analytics.viewed("partner", 1);
  }, [analytics]);

  const onError = (error: unknown) => {
    const key = apiErrorKey(error);
    toastManager.add({
      title: key && tErrors.has(key) ? tErrors(key) : tErrors("generic"),
      type: "error",
    });
  };
  const refresh = () => queryClient.invalidateQueries({ queryKey: partnersQueries.key() });

  const setArchived = useMutation({
    ...partnersMutations.setArchived(),
    onSuccess: () => void refresh(),
    onError,
  });
  const rotate = useMutation({
    ...partnersMutations.rotateStatementToken(),
    onSuccess: () => {
      toastManager.add({ title: t("menu.rotated"), type: "success" });
      void refresh();
    },
    onError,
  });

  // The space's link opens it without an account and sets the partner's
  // e-mails: only a person who manages partners gets it.
  const { data: space } = useQuery({ ...partnersQueries.spaceLink(partnerId), enabled: canManage });
  const spaceUrl = space?.url ?? null;

  const link = partnerLinkUrl(storeUrl, partner.code);
  const rule = formatPartnerRule(partner.commission, currency, t);

  const copySpaceLink = async () => {
    if (!spaceUrl) return;
    try {
      await navigator.clipboard.writeText(spaceUrl);
      analytics.linkShared("space_link");
      toastManager.add({ title: t("menu.spaceCopied"), type: "success" });
    } catch (error) {
      log.warn({ action: "partner_space_copy_failed", error: String(error) });
    }
  };

  return (
    // A container: the two columns below follow the page's width, which the
    // sidebar and the assistant panel take their share of (beside them, the
    // 20rem column left the month a 180px strip at `lg`).
    <div className="@container/partner mx-auto max-w-5xl space-y-6">
      <div>
        <Button
          variant="ghost"
          size="sm"
          className="text-muted-foreground -ml-2 mb-1"
          render={<Link href="/dashboard/visibility/partners" />}
        >
          <ArrowLeft />
          {t("title")}
        </Button>
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <h1 className="min-w-0 text-xl font-bold tracking-tight break-words sm:truncate sm:text-2xl">
              {partner.name}
            </h1>
            {partner.archived && (
              <Badge variant="tertiary" className="shrink-0">
                {t("archived")}
              </Badge>
            )}
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="outline"
                  size="icon"
                  className="shrink-0 max-sm:size-11"
                  aria-label={t("menu.label")}
                />
              }
            >
              <MoreHorizontal className="size-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {/* Its space (gains, e-mails): copy its link, or change it (the old one stops). */}
              {canManage && (
                <>
                  <DropdownMenuItem disabled={!spaceUrl} onClick={() => void copySpaceLink()}>
                    <Link2 className="size-4" />
                    {t("menu.copySpace")}
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => rotate.mutate({ partnerId })}>
                    <RefreshCw className="size-4" />
                    {t("menu.rotateSpace")}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                </>
              )}
              <DropdownMenuItem
                onClick={() => setArchived.mutate({ partnerId, archived: !partner.archived })}
                disabled={!canManage}
              >
                {partner.archived ? (
                  <ArchiveRestore className="size-4" />
                ) : (
                  <Archive className="size-4" />
                )}
                {partner.archived ? t("menu.restore") : t("menu.archive")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        {!canManage && (
          <div className="mt-3">
            <PartnersReadOnlyNotice />
          </div>
        )}
      </div>

      {partner.archived && (
        <Alert>
          <AlertDescription>{t("archivedNotice")}</AlertDescription>
        </Alert>
      )}

      {/* Wide: the month on the left (what is left to pay, then its reservations),
          the terms and the link in a narrow column on the right. Phone: what is
          left to pay, the terms and the link, then the reservations. */}
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 sm:gap-5 @3xl/partner:grid-cols-[minmax(0,1fr)_20rem] @3xl/partner:grid-rows-[auto_1fr]">
        <PartnerStatementCard
          statement={view}
          months={view.months}
          onMonthChange={setMonth}
          analytics={analytics}
          aside={
            <div className="space-y-4 sm:space-y-5 @3xl/partner:col-start-2 @3xl/partner:row-span-2 @3xl/partner:row-start-1">
              <PartnerTermsCard
                canManage={canManage}
                onEdit={() => setEditing(true)}
                partner={partner}
                rule={rule}
              />
              {!partner.archived && (
                <PartnerLinkCard
                  partner={partner}
                  storeName={storeName}
                  link={link}
                  message={
                    spaceUrl
                      ? t("link.message", { store: storeName, link, rule, space: spaceUrl })
                      : t("link.messageWithoutSpace", { store: storeName, link, rule })
                  }
                  onShared={analytics.linkShared}
                  accentColor={accentColor}
                  logoUrl={logoUrl}
                />
              )}
            </div>
          }
        />
      </div>

      <PartnerFormDialog
        storeId={storeId}
        currency={currency}
        open={editing}
        onOpenChange={setEditing}
        partner={partner}
        promoCodes={list?.promoCodes ?? []}
      />
    </div>
  );
};
