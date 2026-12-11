"use client";

import { useId } from "react";

import { useTranslations } from "next-intl";

import { CopyField } from "@louez/ui/components/copy-field";

/** The connection address under its plain name, with a button to copy it. */
export const ConnectAgentAddress = ({ mcpUrl }: { mcpUrl: string }) => {
  const t = useTranslations("agentConnections.guide");
  const labelId = useId();
  return (
    <div className="space-y-s">
      <p id={labelId} className="text-body-m font-medium">
        {t("addressLabel")}
      </p>
      <CopyField
        value={mcpUrl}
        aria-labelledby={labelId}
        copyLabel={t("copy")}
        copiedLabel={t("copied")}
      />
    </div>
  );
};
