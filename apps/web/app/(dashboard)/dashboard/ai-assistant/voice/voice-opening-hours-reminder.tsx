"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { ChevronRight } from "lucide-react";

import { ClockIcon } from "@louez/ui/icons";
import { cn } from "@louez/utils";

interface VoiceOpeningHoursReminderProps {
  /** "Limiter les retraits et retours à vos horaires" is on. */
  hoursEnabled: boolean;
  /** Open days, one line each. */
  lines: string[];
  /** A transfer number is filled in. */
  hasTransferNumber: boolean;
}

/**
 * The answering service hands calls to the human line during opening hours,
 * and only when a transfer number is set AND the hours are enabled
 * (api/voice/incoming). Both conditions sit here, next to the choice, so a
 * silent "answers every call" is visible at a glance.
 */
export const VoiceOpeningHoursReminder = ({
  hoursEnabled,
  lines,
  hasTransferNumber,
}: VoiceOpeningHoursReminderProps) => {
  const t = useTranslations("dashboard.settings.aiVoiceAgent");
  const tHours = useTranslations("dashboard.settings.businessHours");
  const tCommon = useTranslations("common");
  const conditionsMet = hoursEnabled && hasTransferNumber;

  return (
    <div className="space-y-m">
      <div
        className={cn(
          "flex items-start gap-l",
          "corner-l p-l",
          "text-body-m",
          "bg-muted",
          "sm:p-xl",
        )}
      >
        <ClockIcon className="text-muted-foreground mt-xxs size-4 shrink-0" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="font-heavy">{tHours("title")}</p>
          {lines.map((line) => (
            <p key={line} className="text-muted-foreground first-letter:uppercase">
              {line}
            </p>
          ))}
        </div>
        <Link
          href="/dashboard/settings/hours"
          className={cn(
            "inline-flex min-h-11 shrink-0 items-center gap-xs",
            "-my-m",
            "font-heavy underline-offset-2",
            "text-primary-ink",
            "hover:underline sm:min-h-8",
          )}
        >
          {tCommon("edit")}
          <ChevronRight className="size-4" aria-hidden />
        </Link>
      </div>
      <p
        className={cn(
          "text-body-m",
          conditionsMet ? "text-muted-foreground" : "text-warning-ink",
        )}
      >
        {t("hoursCondition", { setting: tHours("enabledLabel") })}
      </p>
    </div>
  );
};
