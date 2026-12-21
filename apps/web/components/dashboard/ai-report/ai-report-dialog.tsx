"use client";

import { useState } from "react";

import { revalidateLogic } from "@tanstack/react-form";
import { useMutation } from "@tanstack/react-query";
import { CircleCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { z } from "zod";

import {
  AI_CONTENT_REPORT_COMMENT_MAX_LENGTH,
  AI_CONTENT_REPORT_REASONS,
  type AiContentReportReason,
} from "@louez/api/contracts/ai-content-reports";
import {
  Button,
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  Label,
  Radio,
  toastManager,
} from "@louez/ui";

import { useAppForm } from "@/hooks/form/form";
import { apiErrorKey } from "@/lib/orpc/errors";
import { aiMutations } from "@/lib/queries/ai.queries";

import { reportInputOf, type AiReportTarget } from "./util.ai-report";

const reasonSchema = z.enum(AI_CONTENT_REPORT_REASONS);
interface AiReportValues {
  /** Empty until the person picks one. */
  reason: AiContentReportReason | "";
  comment: string;
}
const DEFAULT_VALUES: AiReportValues = { reason: "", comment: "" };

interface AiReportDialogProps {
  target: AiReportTarget;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The report reached Louez: the trigger says so. */
  onReported: () => void;
}

/**
 * Reports what an AI made (an answer, a photo) to the team that runs Louez:
 * a reason, an optional comment, then a confirmation in place. A dialog of
 * the page, so the Louez app counts it as an overlay and nothing leaves the app.
 */
export const AiReportDialog = ({ target, open, onOpenChange, onReported }: AiReportDialogProps) => {
  const t = useTranslations("dashboard.aiReport");
  const tErrors = useTranslations("errors");
  const report = useMutation(aiMutations.reportContent());
  const [sent, setSent] = useState(false);

  const schema = z.object({
    reason: z.enum(AI_CONTENT_REPORT_REASONS, { error: t("reasonRequired") }),
    comment: z.string().max(AI_CONTENT_REPORT_COMMENT_MAX_LENGTH, t("commentTooLong")),
  });

  const form = useAppForm({
    defaultValues: DEFAULT_VALUES,
    validationLogic: revalidateLogic({ mode: "submit", modeAfterSubmission: "change" }),
    validators: { onSubmit: schema },
    onSubmit: async ({ value }) => {
      const parsed = schema.parse(value);
      try {
        await report.mutateAsync(reportInputOf(target, parsed));
        setSent(true);
        onReported();
      } catch (error) {
        const key = apiErrorKey(error);
        toastManager.add({
          title: key && tErrors.has(key) ? tErrors(key) : tErrors("generic"),
          type: "error",
        });
      }
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="sm:max-w-md">
        {sent ? (
          <>
            <DialogHeader>
              <CircleCheck aria-hidden className="text-primary size-6" />
              <DialogTitle>{t("sentTitle")}</DialogTitle>
              <DialogDescription role="status">{t("sentDescription")}</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <DialogClose render={<Button type="button" variant="outline" />}>
                {t("close")}
              </DialogClose>
            </DialogFooter>
          </>
        ) : (
          <form.AppForm>
            <form.Form className="contents" formName="ai-report">
              <DialogHeader>
                <DialogTitle>{t("title")}</DialogTitle>
                <DialogDescription>{t("description")}</DialogDescription>
              </DialogHeader>
              <DialogPanel className="space-y-xl">
                <form.AppField name="reason">
                  {(field) => (
                    <form.RadioGroup
                      label={t("reason")}
                      value={field.state.value}
                      onValueChange={(value) => {
                        const picked = reasonSchema.safeParse(value);
                        if (picked.success) field.handleChange(picked.data);
                      }}
                      errors={field.state.meta.errors}
                      className="gap-m"
                    >
                      {AI_CONTENT_REPORT_REASONS.map((reason) => (
                        <Label
                          key={reason}
                          className="flex cursor-pointer items-center gap-m font-normal"
                        >
                          <Radio value={reason} />
                          {t(`reasons.${reason}`)}
                        </Label>
                      ))}
                    </form.RadioGroup>
                  )}
                </form.AppField>
                <form.AppField name="comment">
                  {(field) => (
                    <field.Textarea
                      label={t("comment")}
                      placeholder={t("commentPlaceholder")}
                      maxLength={AI_CONTENT_REPORT_COMMENT_MAX_LENGTH}
                      rows={3}
                    />
                  )}
                </form.AppField>
              </DialogPanel>
              <DialogFooter>
                <DialogClose render={<Button type="button" variant="ghost" />}>
                  {t("cancel")}
                </DialogClose>
                <form.SubscribeButton>{t("send")}</form.SubscribeButton>
              </DialogFooter>
            </form.Form>
          </form.AppForm>
        )}
      </DialogPopup>
    </Dialog>
  );
};
