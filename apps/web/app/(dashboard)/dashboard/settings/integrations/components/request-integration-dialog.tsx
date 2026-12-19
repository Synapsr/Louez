"use client";

import { revalidateLogic } from "@tanstack/react-form";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { z } from "zod";

import {
  Button,
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  toastManager,
} from "@louez/ui";

import { useAppForm } from "@/hooks/form/form";

import { requestIntegration } from "../request-integration-action";

type RequestIntegrationDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The tool typed in the search, to start from. */
  initialTool?: string;
};

export function RequestIntegrationDialog({
  open,
  onOpenChange,
  initialTool = "",
}: RequestIntegrationDialogProps) {
  const t = useTranslations("dashboard.settings.integrationsHub.request");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("dialogTitle")}</DialogTitle>
          <DialogDescription>{t("dialogDescription")}</DialogDescription>
        </DialogHeader>
        {/* Mounted with each opening, so the form starts from the search. */}
        <RequestIntegrationForm initialTool={initialTool} onDone={() => onOpenChange(false)} />
      </DialogPopup>
    </Dialog>
  );
}

function RequestIntegrationForm({
  initialTool,
  onDone,
}: {
  initialTool: string;
  onDone: () => void;
}) {
  const t = useTranslations("dashboard.settings.integrationsHub.request");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");

  const schema = z.object({
    tool: z.string().trim().min(2, t("toolRequired")).max(120),
    usage: z.string().max(1000),
  });

  const send = useMutation({
    mutationFn: async (value: z.infer<typeof schema>) => {
      const result = await requestIntegration({
        tool: value.tool,
        usage: value.usage.trim() || undefined,
      });
      if ("error" in result && result.error) throw new Error(result.error);
    },
    onSuccess: () => {
      toastManager.add({ title: t("sent"), type: "success" });
      onDone();
    },
    onError: (error) => {
      const key = error.message.replace(/^errors\./, "");
      toastManager.add({
        title: tErrors.has(key) ? tErrors(key) : tErrors("generic"),
        type: "error",
      });
    },
  });

  const form = useAppForm({
    defaultValues: { tool: initialTool, usage: "" },
    validationLogic: revalidateLogic({ mode: "submit", modeAfterSubmission: "change" }),
    validators: { onSubmit: schema },
    onSubmit: async ({ value }) => {
      await send.mutateAsync(value).catch(() => undefined);
    },
  });

  return (
    <form.AppForm>
      <form.Form formName="request-integration" className="contents">
        <DialogPanel className="space-y-xl">
          <form.AppField name="tool">
            {(field) => (
              <field.Input label={t("toolLabel")} placeholder={t("toolPlaceholder")} autoFocus />
            )}
          </form.AppField>
          <form.AppField name="usage">
            {(field) => (
              <field.Textarea
                label={t("usageLabel")}
                placeholder={t("usagePlaceholder")}
                rows={3}
              />
            )}
          </form.AppField>
        </DialogPanel>
        <DialogFooter>
          <Button type="button" data-dismiss variant="ghost" onClick={onDone}>
            {tCommon("cancel")}
          </Button>
          <form.SubscribeButton>{t("submit")}</form.SubscribeButton>
        </DialogFooter>
      </form.Form>
    </form.AppForm>
  );
}
