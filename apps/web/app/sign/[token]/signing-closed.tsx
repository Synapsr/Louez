import { useTranslations } from "next-intl";

import { Card, CardDescription, CardHeader, CardTitle } from "@louez/ui";
import { CheckCircleIcon } from "@louez/ui/icons";

/** The end of a link: signed just now or before, or closed (revoked, expired, unknown). */
export const SigningClosed = ({ reason }: { reason: "signed" | "used" | "closed" }) => {
  const t = useTranslations("signing");
  const signed = reason !== "closed";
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
