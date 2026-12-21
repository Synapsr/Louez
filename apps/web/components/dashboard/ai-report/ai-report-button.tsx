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
  /** The flag alone (a photo's toolbar): its name stays its accessible label. */
  iconOnly?: boolean;
  /**
   * The report's dialog opens or closes: a viewer that handles the keyboard
   * itself (the photos' lightbox) yields it meanwhile.
   */
  onDialogOpenChange?: (open: boolean) => void;
}

/**
 * The discreet « Report » under content an AI made: it opens the report
 * dialog, then reads « Reported » once the report reached Louez. Each opening
 * starts a new report.
 */
export const AiReportButton = ({
  target,
  className,
  iconOnly = false,
  onDialogOpenChange,
}: AiReportButtonProps) => {
  const t = useTranslations("dashboard.aiReport");
  const [dialog, setDialog] = useState({ open: false, session: 0 });
  const [reported, setReported] = useState(false);

  const setOpen = (open: boolean) => {
    setDialog((current) => ({
      open,
      session: open ? current.session + 1 : current.session,
    }));
    onDialogOpenChange?.(open);
  };

  return (
    <>
      <button
        type="button"
        disabled={reported}
        aria-label={reported ? t("reported") : t("actionLabel")}
        title={iconOnly ? (reported ? t("reported") : t("actionLabel")) : undefined}
        onClick={() => setOpen(true)}
        className={cn(
          "text-muted-foreground hover:text-foreground inline-flex items-center gap-xs text-body-s transition-colors",
          "focus-visible:ring-ring corner-s focus-visible:ring-2 focus-visible:outline-none",
          "disabled:hover:text-muted-foreground disabled:cursor-default pointer-coarse:min-h-11",
          iconOnly && "justify-center pointer-coarse:min-w-11",
          className,
        )}
      >
        <Flag aria-hidden className={cn("shrink-0", iconOnly ? "size-4" : "size-3.5")} />
        {!iconOnly && (reported ? t("reported") : t("action"))}
      </button>
      {/* Mounted from the first opening: a long conversation holds no form per answer. */}
      {dialog.session > 0 && (
        <AiReportDialog
          key={dialog.session}
          target={target}
          open={dialog.open}
          onOpenChange={(open) => {
            if (!open) setOpen(false);
          }}
          onReported={() => setReported(true)}
        />
      )}
    </>
  );
};
