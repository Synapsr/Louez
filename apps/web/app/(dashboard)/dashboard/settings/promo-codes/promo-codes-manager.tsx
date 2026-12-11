"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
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
  toastManager,
} from "@louez/ui";
import { TagIcon } from "@louez/ui/icons";

import { SettingsSection } from "@/components/dashboard/settings-section";
import { DashboardEmptyState } from "@/components/dashboard/shared/dashboard-empty-state";

import { togglePromoCode, deletePromoCode } from "./actions";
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

  const variants: Record<PromoCodeStatus, { variant: "success" | "expired" | "progress"; label: string }> = {
    active: { variant: "success", label: t("active") },
    inactive: { variant: "expired", label: t("inactive") },
    scheduled: { variant: "progress", label: t("scheduled") },
    expired: { variant: "expired", label: t("expired") },
    exhausted: { variant: "expired", label: t("exhausted") },
  };

  const { variant, label } = variants[status];
  return <Badge variant={variant}>{label}</Badge>;
}

export function PromoCodesManager({ codes, currency, readOnly = false }: PromoCodesManagerProps) {
  const router = useRouter();
  const t = useTranslations("dashboard.settings.promoCodes");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const format = useFormatter();
  const [isLoading, setIsLoading] = useState(false);

  // Form dialog
  const [formDialogOpen, setFormDialogOpen] = useState(false);
  const [editingCode, setEditingCode] = useState<PromoCode | null>(null);

  // Delete dialog
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [codeToDelete, setCodeToDelete] = useState<PromoCode | null>(null);

  const handleToggle = async (code: PromoCode) => {
    if (readOnly) return;
    setIsLoading(true);
    try {
      const result = await togglePromoCode(code.id);
      if (result.error) {
        toastManager.add({ title: tErrors(result.error.replace("errors.", "")), type: "error" });
      } else {
        toastManager.add({
          title: code.isActive ? t("deactivated") : t("activated"),
          type: "success",
        });
        router.refresh();
      }
    } catch {
      toastManager.add({ title: tErrors("generic"), type: "error" });
    } finally {
      setIsLoading(false);
    }
  };

  const handleDelete = async () => {
    if (readOnly || !codeToDelete) return;

    setIsLoading(true);
    try {
      const result = await deletePromoCode(codeToDelete.id);
      if (result.error) {
        toastManager.add({ title: tErrors(result.error.replace("errors.", "")), type: "error" });
      } else {
        toastManager.add({ title: t("deleted"), type: "success" });
        setDeleteDialogOpen(false);
        setCodeToDelete(null);
        router.refresh();
      }
    } catch {
      toastManager.add({ title: tErrors("generic"), type: "error" });
    } finally {
      setIsLoading(false);
    }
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
    return formatCurrency(parseFloat(code.value), currency);
  };

  const formatUsage = (code: PromoCode) => {
    if (code.maxUsageCount !== null) {
      return `${code.currentUsageCount} / ${code.maxUsageCount}`;
    }
    return `${code.currentUsageCount}`;
  };

  // Validity in words, in the viewer's date format.
  const formatDateRange = (code: PromoCode) => {
    const date = (value: Date) => format.dateTime(value, { dateStyle: "short" });
    if (code.startsAt && code.expiresAt)
      return t("validBetween", { start: date(code.startsAt), end: date(code.expiresAt) });
    if (code.startsAt) return t("validFrom", { date: date(code.startsAt) });
    if (code.expiresAt) return t("validUntil", { date: date(code.expiresAt) });
    return null;
  };

  const createButton = (
    <Button onClick={openCreateDialog} data-demo-target="promo-create">
      <Plus />
      {t("createCode")}
    </Button>
  );

  return (
    <>
      {codes.length === 0 ? (
        // The page title already names the list: the empty card needs no header.
        <SettingsSection>
          <DashboardEmptyState
            icon={TagIcon}
            title={t("noPromoCodes")}
            description={t("noPromoCodesDescription")}
            action={createButton}
          />
        </SettingsSection>
      ) : (
        <SettingsSection title={t("count", { count: codes.length })} action={createButton}>
          {codes.map((code) => {
            const status = getPromoCodeStatus(code);
            const dateRange = formatDateRange(code);

            return (
              <div key={code.id} className="flex items-start justify-between gap-l">
                <div className="min-w-0 flex-1 space-y-xs">
                  <div className="flex flex-wrap items-center gap-m">
                    <code className="bg-muted corner-s px-m py-xxs text-body-m font-heavy break-all">
                      {code.code}
                    </code>
                    <StatusBadge status={status} />
                    <span className="text-primary-ink text-body-m font-medium">
                      -{formatValue(code)}
                    </span>
                  </div>
                  <div className="text-muted-foreground flex flex-wrap items-center gap-x-xl gap-y-xs text-body-m">
                    <span>
                      {t("usageLabel")}: {formatUsage(code)}
                    </span>
                    {code.minimumAmount && parseFloat(code.minimumAmount) > 0 && (
                      <span>
                        {t("minLabel")}: {formatCurrency(parseFloat(code.minimumAmount), currency)}
                      </span>
                    )}
                    {dateRange && <span>{dateRange}</span>}
                  </div>
                  {code.description && (
                    <p className="text-muted-foreground line-clamp-2 text-body-m italic">
                      {code.description}
                    </p>
                  )}
                </div>
                <DropdownMenu modal={!readOnly}>
                  <DropdownMenuTrigger
                    disabled={readOnly}
                    render={
                      <Button
                        variant="ghost"
                        size="icon"
                        className="-my-xs shrink-0"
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
              </div>
            );
          })}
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
    </>
  );
}
