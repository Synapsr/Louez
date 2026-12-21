"use client";

import { useState } from "react";

import { Flag } from "lucide-react";
import { useTranslations } from "next-intl";

import { cn } from "@louez/utils";

import { AiReportDialog } from "./ai-report-dialog";
import type { AiReportTarget } from "./util.ai-report";

interface AiReportButtonProps {
  target: AiReportTarget;
  className?: string;
}

/**
 * The discreet « Report » under content an AI made: it opens the report
 * dialog, then reads « Reported » once the report reached Louez. Each opening
 * starts a new report.
 */
export const AiReportButton = ({ target, className }: AiReportButtonProps) => {
  const t = useTranslations("dashboard.aiReport");
  const [dialog, setDialog] = useState({ open: false, session: 0 });
  const [reported, setReported] = useState(false);

  return (
    <>
      <button
        type="button"
        disabled={reported}
        aria-label={reported ? t("reported") : t("actionLabel")}
        onClick={() => setDialog((current) => ({ open: true, session: current.session + 1 }))}
        className={cn(
          "text-muted-foreground hover:text-foreground inline-flex items-center gap-xs text-body-s transition-colors",
          "focus-visible:ring-ring corner-s focus-visible:ring-2 focus-visible:outline-none",
          "disabled:hover:text-muted-foreground disabled:cursor-default pointer-coarse:min-h-11",
          className,
        )}
      >
        <Flag aria-hidden className="size-3.5 shrink-0" />
        {reported ? t("reported") : t("action")}
      </button>
      {/* Mounted from the first opening: a long conversation holds no form per answer. */}
      {dialog.session > 0 && (
        <AiReportDialog
          key={dialog.session}
          target={target}
          open={dialog.open}
          onOpenChange={(open) => setDialog((current) => ({ ...current, open }))}
          onReported={() => setReported(true)}
        />
      )}
    </>
  );
};
