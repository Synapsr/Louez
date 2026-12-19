"use client";

import { useState, useTransition } from "react";

import { useRouter } from "next/navigation";

import { useTranslations } from "next-intl";

import { Button, Textarea, toastManager } from "@louez/ui";

import { getErrorMessageKey } from "@/lib/utils/util.error-message";

import { ReadingSection } from "../../reservations/[id]/reservation-reading-sections";
import { updateCustomerNotes } from "../actions";

interface CustomerNotesProps {
  notes: string;
  /** The record the notes belong to; without it (landing demos) they are read only. */
  customerId?: string;
}

/**
 * The notes, saved on their own as in prod: a note is written down whatever
 * the rest of the record lacks (a required field added since, an old phone
 * format). Typed in place; Cancel and Save show once they change. Read only
 * in the landing demos.
 */
export const CustomerNotes = ({ notes, customerId }: CustomerNotesProps) => {
  const t = useTranslations("dashboard.customers");
  const tErrors = useTranslations("errors");
  const router = useRouter();
  const [saved, setSaved] = useState(notes);
  const [draft, setDraft] = useState(notes);
  const [isPending, startTransition] = useTransition();
  const isDirty = draft !== saved;

  if (!customerId) {
    return (
      <ReadingSection id="customer-note" title={t("notes.title")}>
        {notes ? (
          <p className="whitespace-pre-wrap text-body-m">{notes}</p>
        ) : (
          <p className="text-body-m text-muted-foreground">{t("notes.empty")}</p>
        )}
      </ReadingSection>
    );
  }

  const handleSave = () => {
    startTransition(async () => {
      const result = await updateCustomerNotes(customerId, draft);
      if ("error" in result && result.error) {
        const key = getErrorMessageKey(result.error);
        toastManager.add({
          title: tErrors.has(key) ? tErrors(key) : tErrors("generic"),
          type: "error",
        });
        return;
      }
      setSaved(draft);
      toastManager.add({ title: t("detail.sectionSaved"), type: "success" });
      router.refresh();
    });
  };

  return (
    <ReadingSection id="customer-note" title={t("notes.title")}>
      <div className="space-y-m">
        <Textarea
          aria-label={t("notes.title")}
          rows={3}
          value={draft}
          placeholder={t("notes.placeholder")}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (
              isDirty &&
              !isPending &&
              event.key === "Enter" &&
              (event.metaKey || event.ctrlKey)
            ) {
              event.preventDefault();
              handleSave();
            }
          }}
          data-attr="customer-notes"
        />
        {isDirty && (
          <div className="flex justify-end gap-s">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isPending}
              onClick={() => setDraft(saved)}
            >
              {t("notes.cancel")}
            </Button>
            <Button
              type="button"
              size="sm"
              isPending={isPending}
              pendingContent={t("notes.saving")}
              onClick={handleSave}
            >
              {t("notes.save")}
            </Button>
          </div>
        )}
      </div>
    </ReadingSection>
  );
};
