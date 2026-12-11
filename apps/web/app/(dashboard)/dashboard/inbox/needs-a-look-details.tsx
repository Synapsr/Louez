"use client";

import Link from "next/link";

import { useTranslations } from "next-intl";

import {
  DescriptionDetails,
  DescriptionItem,
  DescriptionList,
  DescriptionTerm,
} from "@louez/ui/components/description-list";

import type { NeedsALookDisplay } from "@/lib/inbox/needs-a-look-display";

import { NeedsALookHandleDialog } from "./needs-a-look-handle-dialog";

interface NeedsALookDetailsProps {
  display: NeedsALookDisplay;
  canAcknowledge: boolean;
  pending: boolean;
  onAcknowledge: () => Promise<unknown>;
}

/** What happened and what to do, the references, and "Mark as handled". */
export const NeedsALookDetails = ({
  display,
  canAcknowledge,
  pending,
  onAcknowledge,
}: NeedsALookDetailsProps) => {
  const t = useTranslations("dashboard.needsALook");

  return (
    <div className="ms-[calc(var(--space-xxl)*2.25)] space-y-l pe-m pt-xs pb-l text-body-m sm:ms-[calc(var(--space-xxl)*7/3)]">
      <div className="space-y-s">
        {display.sentences.map((sentence) => (
          <p key={sentence.key} className="text-pretty">
            {t(sentence.key, sentence.values)}
          </p>
        ))}
      </div>
      {display.facts.length > 0 && (
        // The references as a two-column table: each term, then its value
        // left-aligned in one column.
        <DescriptionList className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-l gap-y-xs">
          {display.facts.map((fact) => (
            <DescriptionItem key={fact.label} className="contents">
              <DescriptionTerm>{t(fact.label)}</DescriptionTerm>
              <DescriptionDetails className="truncate text-start font-data text-body-s font-regular select-all">
                {fact.value}
              </DescriptionDetails>
            </DescriptionItem>
          ))}
        </DescriptionList>
      )}
      <div className="flex flex-wrap items-center gap-x-xl gap-y-m">
        {display.secondary && (
          <Link
            href={display.secondary.href}
            className="text-primary font-medium underline-offset-4 hover:underline"
          >
            {t(display.secondary.label)}
          </Link>
        )}
        {canAcknowledge && (
          <NeedsALookHandleDialog
            heldBack={display.heldBack}
            pending={pending}
            onConfirm={onAcknowledge}
          />
        )}
      </div>
    </div>
  );
};
