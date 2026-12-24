import { useTranslations } from "next-intl";

import { Card, CardDescription, CardHeader, CardTitle } from "@louez/ui";
import { CheckCircleIcon } from "@louez/ui/icons";

/** Why a link's page signs nothing more. */
export type SigningClosedReason = "signed" | "used" | "closed" | "stale" | "unavailable";

/**
 * The end of a link: signed just now or before; closed (revoked, expired,
 * unknown); its document changed since it was made (`stale`), or not
 * rendered (`unavailable`): the customer asks the store for a new link.
 */
export const SigningClosed = ({ reason }: { reason: SigningClosedReason }) => {
  const t = useTranslations("signing");
  const signed = reason === "signed" || reason === "used";
  return (
    <Card>
      <CardHeader className="items-center space-y-m p-xxl text-center sm:p-xxl">
        {signed && <CheckCircleIcon className="size-12 text-success" aria-hidden />}
        <CardTitle className="text-body-xl">{t(`${reason}.title`)}</CardTitle>
        <CardDescription>{t(`${reason}.description`)}</CardDescription>
      </CardHeader>
    </Card>
  );
};
