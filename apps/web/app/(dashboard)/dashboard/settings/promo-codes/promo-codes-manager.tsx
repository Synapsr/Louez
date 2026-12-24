"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { useFormatter, useTranslations } from "next-intl";
import { Plus, MoreHorizontal, Pencil, Trash2, Power, PowerOff } from "lucide-react";
import { formatCurrency } from "@louez/utils";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogIcon,
  AlertDialogTitle,
  Badge,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
  toastManager,
} from "@louez/ui";
import { Meter, MeterIndicator, MeterTrack } from "@louez/ui/components/meter";
import { useCopyToClipboard } from "@louez/ui/hooks/use-copy-to-clipboard";
import { SettingsPageShell } from "@/components/dashboard/settings-page-shell";
import { SettingsSection } from "@/components/dashboard/settings-section";
import { useStoreTimezone } from "@/contexts/store-context";
import { HomeEmptyState } from "@/components/dashboard/home/home-empty-state";
import { apiErrorText } from "@/lib/orpc/errors";
import { promoCodesMutations } from "@/lib/queries/promo-codes.queries";
import { useFormatLocale } from "@/hooks/use-format-locale";

import { PromoCodeFormDialog } from "./promo-code-form";

interface PromoCode {
  id: string;
  code: string;
  description: string | null;
  type: "percentage" | "fixed";
  value: string;
  minimumAmount: string | null;
  maxUsageCount: number | null;
  currentUsageCount: number;
  startsAt: Date | null;
  expiresAt: Date | null;
  isActive: boolean;
  createdAt: Date;
}

interface PromoCodesManagerProps {
  codes: PromoCode[];
  currency: string;
  readOnly?: boolean;
}

type PromoCodeStatus = "active" | "inactive" | "scheduled" | "expired" | "exhausted";

function getPromoCodeStatus(code: PromoCode): PromoCodeStatus {
  if (!code.isActive) return "inactive";
  const now = new Date();
  if (code.expiresAt && code.expiresAt < now) return "expired";
  // On, but its start date is still ahead: say so rather than "inactive".
  if (code.startsAt && code.startsAt > now) return "scheduled";
  if (code.maxUsageCount !== null && code.currentUsageCount >= code.maxUsageCount)
    return "exhausted";
  return "active";
}

function StatusBadge({ status }: { status: PromoCodeStatus }) {
  const t = useTranslations("dashboard.settings.promoCodes");

  const variants: Record<
    PromoCodeStatus,
    { variant: "success" | "expired" | "progress"; label: string }
  > = {
    active: { variant: "success", label: t("active") },
    inactive: { variant: "expired", label: t("inactive") },
    scheduled: { variant: "progress", label: t("scheduled") },
    expired: { variant: "expired", label: t("expired") },
    exhausted: { variant: "expired", label: t("exhausted") },
  };

  const { variant, label } = variants[status];
  return <Badge variant={variant}>{label}</Badge>;
}

/** The code itself, copied in one click; the tooltip and a toast say it reached the clipboard. */
function PromoCodeCopyButton({ code }: { code: string }) {
  const t = useTranslations("dashboard.settings.promoCodes");
  const { copy, copied } = useCopyToClipboard({
    onCopy: () => toastManager.add({ title: t("copied", { code }), type: "success" }),
  });

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            onClick={() => copy(code)}
            aria-label={t("copyCode", { code })}
            className="hover:bg-accent focus-visible:ring-ring/50 inline-flex max-w-full corner-s bg-muted px-m py-xxs outline-none transition-colors focus-visible:ring-[3px]"
          />
        }
      >
        <span className="truncate font-data text-body-m font-heavy">{code}</span>
      </TooltipTrigger>
      <TooltipPopup>{copied ? t("copiedShort") : t("copyCode", { code })}</TooltipPopup>
    </Tooltip>
  );
}

/** Times used, and against its limit a gauge of how much is left. */
function PromoCodeUsage({ used, max, label }: { used: number; max: number | null; label: string }) {
  if (max === null) return <span className="tabular-nums">{used}</span>;

  return (
    <div className="flex w-24 flex-col gap-xs">
      <span className="tabular-nums">
        {used} / {max}
      </span>
      <Meter aria-label={label} min={0} max={max} value={Math.min(used, max)} size="sm">
        <MeterTrack>
          <MeterIndicator className="corner-full" />
        </MeterTrack>
      </Meter>
    </div>
  );
}

export function PromoCodesManager({ codes, currency, readOnly = false }: PromoCodesManagerProps) {
  const { intl: formatLocale } = useFormatLocale();
  const router = useRouter();
  const t = useTranslations("dashboard.settings.promoCodes");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const format = useFormatter();
  const timezone = useStoreTimezone();
  const [isRefreshing, startRefresh] = useTransition();
  const toggleCode = useMutation(promoCodesMutations.toggle());
  const deleteCode = useMutation(promoCodesMutations.delete());
  const isLoading = toggleCode.isPending || deleteCode.isPending || isRefreshing;

  // Form dialog
  const [formDialogOpen, setFormDialogOpen] = useState(false);
  const [editingCode, setEditingCode] = useState<PromoCode | null>(null);

  // Delete dialog
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [codeToDelete, setCodeToDelete] = useState<PromoCode | null>(null);

  const showError = (error: unknown) =>
    toastManager.add({ title: apiErrorText(error, tErrors), type: "error" });

  const handleToggle = (code: PromoCode) => {
    if (readOnly) return;
    toggleCode.mutate(
      { promoCodeId: code.id },
      {
        onSuccess: () => {
          toastManager.add({
            title: code.isActive ? t("deactivated") : t("activated"),
            type: "success",
          });
          startRefresh(() => router.refresh());
        },
        onError: showError,
      },
    );
  };

  const handleDelete = () => {
    if (readOnly || !codeToDelete) return;
    deleteCode.mutate(
      { promoCodeId: codeToDelete.id },
      {
        onSuccess: () => {
          toastManager.add({ title: t("deleted"), type: "success" });
          setDeleteDialogOpen(false);
          setCodeToDelete(null);
          startRefresh(() => router.refresh());
        },
        onError: showError,
      },
    );
  };

  const openEditDialog = (code: PromoCode) => {
    setEditingCode(code);
    setFormDialogOpen(true);
  };

  const openCreateDialog = () => {
    setEditingCode(null);
    setFormDialogOpen(true);
  };

  const formatValue = (code: PromoCode) => {
    if (code.type === "percentage") return `${parseFloat(code.value)}%`;
    return formatCurrency(parseFloat(code.value), currency, formatLocale);
  };

  // Validity in words, in the viewer's date format, on the store's calendar;
  // "Always" when open-ended.
  const formatValidity = (code: PromoCode) => {
    const options = {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: timezone,
    } as const;
    if (code.startsAt && code.expiresAt)
      return format.dateTimeRange(code.startsAt, code.expiresAt, options);
    if (code.startsAt) return t("validFrom", { date: format.dateTime(code.startsAt, options) });
    if (code.expiresAt) return t("validUntil", { date: format.dateTime(code.expiresAt, options) });
    return t("always");
  };

  const createButton = (
    <Button onClick={openCreateDialog} data-demo-target="promo-create">
      <Plus />
      {t("createCode")}
    </Button>
  );

  return (
    // The create button sits beside the page title, once there is a list to add to.
    <SettingsPageShell
      title={t("title")}
      description={t("description")}
      actions={codes.length > 0 ? createButton : undefined}
    >
      {codes.length === 0 ? (
        // The design system's empty state: the coupons drawn, a title, one line,
        // and the way forward (the header has no button until a code exists).
        <section className="flex">
          <HomeEmptyState
            illustration="promoCodes"
            title={t("noPromoCodes")}
            description={t("noPromoCodesDescription")}
            action={
              <Button variant="outline" onClick={openCreateDialog} data-demo-target="promo-create">
                <Plus />
                {t("createCode")}
              </Button>
            }
          />
        </section>
      ) : (
        <SettingsSection>
          <Table>
            <TableHeader className="bg-transparent">
              <TableRow>
                <TableHead className="ps-zero">{t("columns.code")}</TableHead>
                <TableHead>{t("columns.discount")}</TableHead>
                <TableHead className="hidden @2xl/section:table-cell">
                  {t("columns.used")}
                </TableHead>
                <TableHead className="hidden @xl/section:table-cell">
                  {t("columns.valid")}
                </TableHead>
                <TableHead>{t("columns.status")}</TableHead>
                <TableHead className="w-0 pe-zero">
                  <span className="sr-only">{tCommon("actions")}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {codes.map((code) => {
                const minimum = code.minimumAmount ? parseFloat(code.minimumAmount) : 0;

                return (
                  <TableRow key={code.id}>
                    <TableCell className="max-w-64 ps-zero">
                      <PromoCodeCopyButton code={code.code} />
                      {code.description && (
                        <p className="text-muted-foreground mt-xxs truncate text-body-s">
                          {code.description}
                        </p>
                      )}
                      {/* Narrow card (a phone): the usage and validity columns are
                          hidden, so they read here, on one line (prod kept them). */}
                      <p className="text-muted-foreground mt-xxs text-body-s tabular-nums whitespace-normal @2xl/section:hidden">
                        <span>
                          {t("columns.used")} {code.currentUsageCount}
                          {code.maxUsageCount !== null && ` / ${code.maxUsageCount}`}
                        </span>
                        <span className="@xl/section:hidden"> · {formatValidity(code)}</span>
                      </p>
                    </TableCell>
                    <TableCell>
                      <span className="text-body-m font-heavy">-{formatValue(code)}</span>
                      {minimum > 0 && (
                        <p className="text-muted-foreground text-body-s">
                          {t("fromAmount", {
                            amount: formatCurrency(minimum, currency, formatLocale),
                          })}
                        </p>
                      )}
                    </TableCell>
                    <TableCell className="hidden @2xl/section:table-cell">
                      <PromoCodeUsage
                        used={code.currentUsageCount}
                        max={code.maxUsageCount}
                        label={t("columns.used")}
                      />
                    </TableCell>
                    <TableCell className="text-muted-foreground hidden whitespace-normal @xl/section:table-cell">
                      {formatValidity(code)}
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={getPromoCodeStatus(code)} />
                    </TableCell>
                    <TableCell className="pe-zero text-right">
                      <DropdownMenu modal={!readOnly}>
                        <DropdownMenuTrigger
                          disabled={readOnly}
                          render={
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`${tCommon("actions")} ${code.code}`}
                            />
                          }
                        >
                          <MoreHorizontal className="h-4 w-4" />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" finalFocus={readOnly ? false : undefined}>
                          <DropdownMenuItem onClick={() => openEditDialog(code)}>
                            <Pencil />
                            {tCommon("edit")}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => handleToggle(code)}
                            disabled={isLoading || readOnly}
                          >
                            {code.isActive ? (
                              <>
                                <PowerOff />
                                {t("deactivate")}
                              </>
                            ) : (
                              <>
                                <Power />
                                {t("activate")}
                              </>
                            )}
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            variant="destructive"
                            disabled={readOnly}
                            onClick={() => {
                              if (readOnly) return;
                              setCodeToDelete(code);
                              setDeleteDialogOpen(true);
                            }}
                          >
                            <Trash2 />
                            {tCommon("delete")}
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </SettingsSection>
      )}

      <PromoCodeFormDialog
        open={formDialogOpen}
        onOpenChange={setFormDialogOpen}
        editingCode={editingCode}
        currency={currency}
        readOnly={readOnly}
      />

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogIcon tone="destructive">
              <Trash2 />
            </AlertDialogIcon>
            <AlertDialogTitle>{t("deleteConfirmTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("deleteConfirm")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter variant="stacked">
            <AlertDialogClose render={<Button variant="ghost" size="lg" />}>
              {tCommon("cancel")}
            </AlertDialogClose>
            <AlertDialogClose
              render={<Button variant="destructive" size="xl" isPending={isLoading} />}
              onClick={handleDelete}
              disabled={isLoading}
            >
              {tCommon("delete")}
            </AlertDialogClose>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SettingsPageShell>
  );
}
