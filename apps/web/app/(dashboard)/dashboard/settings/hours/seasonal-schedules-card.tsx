"use client";

import { useState } from "react";

import { format } from "date-fns";
import { CalendarRange, Pencil, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";

import type { BusinessHours, SeasonalBusinessHours } from "@louez/types";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@louez/ui";

import { DashboardEmptyState } from "@/components/dashboard/shared/dashboard-empty-state";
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

  return (
    <Card className="min-w-0">
      <CardHeader>
        <div className="flex min-w-0 items-center justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <CardTitle className="flex min-w-0 items-center gap-2">
              <CalendarRange className="h-5 w-5 shrink-0" />
              {t("seasonal.title")}
            </CardTitle>
            <CardDescription>{t("seasonal.description")}</CardDescription>
          </div>
          <Button type="button" size="sm" variant="outline" onClick={openCreate}>
            <Plus className="mr-1.5 h-4 w-4" />
            {t("seasonal.add")}
          </Button>
        </div>
      </CardHeader>

      <CardContent className="min-w-0">
        {seasons.length === 0 ? (
          <DashboardEmptyState
            icon={CalendarRange}
            title={t("seasonal.emptyTitle")}
            description={t("seasonal.emptyDescription")}
            className="py-xl"
          />
        ) : (
          <div className="space-y-2">
            {seasons.map((season, index) => {
              const openDays = Object.values(season.schedule).filter((day) => day.isOpen).length;
              return (
                <div
                  key={season.id}
                  className="flex items-center justify-between gap-3 rounded-lg border p-3"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="truncate text-sm font-medium">{season.name}</p>
                    <p className="text-muted-foreground text-xs">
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
                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8"
                      onClick={() => openEdit(index)}
                      aria-label={t("seasonal.editTitle")}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8"
                      onClick={() => onRemove(index)}
                      aria-label={t("seasonal.delete")}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>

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
    </Card>
  );
};
