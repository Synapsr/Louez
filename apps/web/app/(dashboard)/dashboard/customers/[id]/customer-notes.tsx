"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { Button, Textarea, toastManager } from "@louez/ui";

import { apiErrorText } from "@/lib/orpc/errors";
import { customersMutations } from "@/lib/queries/customers.queries";

import { ReadingSection } from "../../reservations/[id]/reservation-reading-sections";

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
  const { mutate, isPending } = useMutation(customersMutations.updateNotes());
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
    mutate(
      { customerId, notes: draft },
      {
        onSuccess: () => {
          setSaved(draft);
          toastManager.add({ title: t("detail.sectionSaved"), type: "success" });
          router.refresh();
        },
        onError: (error) =>
          toastManager.add({
            title: apiErrorText(error, tErrors, "updateNotesError"),
            type: "error",
          }),
      },
    );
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
