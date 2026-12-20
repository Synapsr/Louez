"use client";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription, Button } from "@louez/ui";
import { TriangleAlertIcon } from "@louez/ui/icons";
import { passkeyMutations } from "@/lib/queries/passkey.queries";

export const PasskeyReauthenticate = () => {
  const t = useTranslations("auth.passkey");
  const mutation = useMutation(passkeyMutations.reauthenticate());
  return (
    <div className="space-y-m">
      <Button
        variant="outline"
        size="lg"
        onClick={() => mutation.mutate()}
        disabled={mutation.isPending}
      >
        {t("reauthenticate")}
      </Button>
      {mutation.isError && (
        <Alert variant="error">
          <TriangleAlertIcon />
          <AlertDescription>{t("errors.failed")}</AlertDescription>
        </Alert>
      )}
    </div>
  );
};
