"use client";

import type { ComponentType } from "react";

import { ChevronRight, MapPin, QrCode, Send } from "lucide-react";
import { useTranslations } from "next-intl";

import type { VisibilityStep, VisibilityStepKey } from "@louez/api/contracts/visibility";
import { Badge, Button } from "@louez/ui";

import { ChecklistRow } from "@/components/dashboard/shared/checklist-card";

const STEP_ICONS: Record<VisibilityStepKey, ComponentType<{ className?: string }>> = {
  share_contacts: Send,
  qr_poster: QrCode,
  google_business: MapPin,
};

interface VisibilityStepRowProps {
  step: VisibilityStep;
  index: number;
  isFirst: boolean;
  isLast: boolean;
  onOpen: () => void;
}

/** One step of the guide: what it is, why, and its status or the button that opens its tool. */
export const VisibilityStepRow = ({
  step,
  index,
  isFirst,
  isLast,
  onOpen,
}: VisibilityStepRowProps) => {
  const t = useTranslations("dashboard.visibility");
  const decided = step.status !== "todo";

  return (
    <ChecklistRow
      action={
        decided ? (
          <div className="flex shrink-0 items-center gap-xs">
            <Badge variant={step.status === "done" ? "success" : "tertiary"}>
              {t(`status.${step.status}`)}
            </Badge>
            <Button aria-label={t("actions.open")} onClick={onOpen} size="icon-sm" variant="ghost">
              <ChevronRight />
            </Button>
          </div>
        ) : (
          <Button className="shrink-0 self-start sm:self-center" onClick={onOpen} size="sm">
            {t("actions.start")}
          </Button>
        )
      }
      description={t(`steps.${step.key}.description`)}
      icon={STEP_ICONS[step.key]}
      isFirst={isFirst}
      isLast={isLast}
      srPrefix={`${index + 1}. `}
      status={step.status}
      title={t(`steps.${step.key}.title`)}
    />
  );
};
