"use client";

import { type ReactNode, useState } from "react";

import { format } from "date-fns";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";

import type { BusinessHours, SeasonalBusinessHours } from "@louez/types";
import { Button, Tooltip, TooltipContent, TooltipTrigger } from "@louez/ui";

import { SettingsSection } from "@/components/dashboard/settings-section";
import { useFormatLocale } from "@/hooks/use-format-locale";

import { SeasonalScheduleDialog } from "./seasonal-schedule-dialog";

interface SeasonalSchedulesCardProps {
  seasons: SeasonalBusinessHours[];
  fallbackSchedule: BusinessHours["schedule"];
  onAdd: (season: SeasonalBusinessHours) => void;
  onUpdate: (index: number, season: SeasonalBusinessHours) => void;
  onRemove: (index: number) => void;
}

/**
 * Dashboard card managing seasonal opening-hours overrides (`BusinessHours.seasonalSchedules`).
 */
export const SeasonalSchedulesCard = ({
  seasons,
  fallbackSchedule,
  onAdd,
  onUpdate,
  onRemove,
}: SeasonalSchedulesCardProps) => {
  const t = useTranslations("dashboard.settings.businessHours");
  const { dateFns: dateLocale } = useFormatLocale();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);

  const editingSeason = editingIndex !== null ? (seasons[editingIndex] ?? null) : null;

  const openCreate = () => {
    setEditingIndex(null);
    setDialogOpen(true);
  };

  const openEdit = (index: number) => {
    setEditingIndex(index);
    setDialogOpen(true);
  };

  const handleSave = (season: SeasonalBusinessHours) => {
    if (editingIndex !== null) {
      onUpdate(editingIndex, season);
    } else {
      onAdd(season);
    }
    setDialogOpen(false);
    setEditingIndex(null);
  };

  const iconButton = (label: string, onClick: () => void, icon: ReactNode, danger = false) => (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className={
              danger
                ? "text-muted-foreground hover:text-destructive shrink-0"
                : "text-muted-foreground hover:text-foreground shrink-0"
            }
            onClick={onClick}
            aria-label={label}
          />
        }
      >
        {icon}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );

  return (
    <>
      <SettingsSection
        title={t("seasonal.title")}
        description={t("seasonal.description")}
        action={
          <Button type="button" variant="outline" onClick={openCreate}>
            <Plus className="size-4" />
            {t("seasonal.add")}
          </Button>
        }
      >
        {seasons.length === 0 ? (
          <div className="space-y-xxs">
            <p className="text-body-m font-medium">{t("seasonal.emptyTitle")}</p>
            <p className="text-muted-foreground text-body-m">{t("seasonal.emptyDescription")}</p>
          </div>
        ) : (
          seasons.map((season, index) => {
            const openDays = Object.values(season.schedule).filter((day) => day.isOpen).length;
            return (
              <div key={season.id} className="flex min-w-0 items-start justify-between gap-xl">
                <div className="min-w-0 space-y-xxs">
                  <p className="truncate text-body-m font-medium">{season.name}</p>
                  <p className="text-muted-foreground text-body-m tabular-nums">
                    {format(new Date(`${season.startDate}T12:00:00`), "dd MMM yyyy", {
                      locale: dateLocale,
                    })}
                    {" – "}
                    {format(new Date(`${season.endDate}T12:00:00`), "dd MMM yyyy", {
                      locale: dateLocale,
                    })}
                    {" · "}
                    {t("seasonal.openDaysCount", { count: openDays })}
                  </p>
                </div>
                <div className="-my-s flex shrink-0 items-center gap-xs">
                  {iconButton(
                    t("seasonal.editTitle"),
                    () => openEdit(index),
                    <Pencil className="size-4" />,
                  )}
                  {iconButton(
                    t("seasonal.delete"),
                    () => onRemove(index),
                    <Trash2 className="size-4" />,
                    true,
                  )}
                </div>
              </div>
            );
          })
        )}
      </SettingsSection>

      {dialogOpen ? (
        <SeasonalScheduleDialog
          key={editingSeason?.id ?? "new"}
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          initialSeason={editingSeason}
          fallbackSchedule={fallbackSchedule}
          onSave={handleSave}
        />
      ) : null}
    </>
  );
};
