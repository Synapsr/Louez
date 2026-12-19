import { ArrowUpRight } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { Button } from "@louez/ui";

import { env } from "@/env";

/**
 * On a demo store (lib/demo), the customer's booking page leads on to the
 * same booking on the rental side: the dashboard of the store, where the
 * visitor's demo account is signed in.
 */
export const DemoOwnerSideCard = async ({ reservationId }: { reservationId: string }) => {
  const t = await getTranslations("demo.ownerSide");
  const href = `${env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, "")}/dashboard/reservations/${reservationId}`;
  return (
    <div
      data-slot="demo-owner-side"
      className="flex flex-col gap-l corner-xl bg-inverse p-xl text-inverse-foreground sm:flex-row sm:items-center sm:gap-xxl sm:p-xxl"
    >
      <div className="min-w-0 flex-1">
        <p className="text-body-l font-medium">{t("title")}</p>
        <p className="text-body-m text-inverse-foreground/70">{t("description")}</p>
      </div>
      <Button variant="inverse" touch className="w-full sm:w-auto" render={<a href={href} />}>
        {t("cta")}
        <ArrowUpRight data-slot="icon" />
      </Button>
    </div>
  );
};
