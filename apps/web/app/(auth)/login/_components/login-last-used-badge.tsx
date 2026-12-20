"use client";

import { useTranslations } from "next-intl";

import { Badge } from "@louez/ui";
import { ClockIcon } from "@louez/ui/icons";

/**
 * « Dernière utilisée », inside the control of the method this browser signed in with last
 * (a fact, in stone and ink): it is read as part of that control's name.
 */
export const LoginLastUsedBadge = () => {
  const t = useTranslations("auth");
  return (
    <Badge variant="secondary">
      <ClockIcon aria-hidden="true" />
      {t("lastUsed")}
    </Badge>
  );
};
