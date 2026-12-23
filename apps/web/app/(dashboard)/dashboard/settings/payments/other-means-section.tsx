"use client";

import Link from "next/link";

import { useTranslations } from "next-intl";

import type { PaymentInstructions } from "@louez/types";
import { Button } from "@louez/ui";

import { SettingsSection } from "@/components/dashboard/settings-section";

import { DirectPaymentTile } from "./direct-payment-tile";
import { ProcessorTile } from "./processor-tile";
import { PROCESSORS_HREF, type StoreProcessor } from "./util.payment-processors";

/** With the tile of the direct payment, one row. */
const PROCESSORS_SHOWN = 3;

interface OtherMeansSectionProps {
  title: string;
  /** Those the store can use beside what it uses now; null for a member who may not choose. */
  processors: StoreProcessor[] | null;
  instructions: PaymentInstructions | null;
}

/**
 * What else a store can be paid with, in one row: a few processors, then no processor at
 * all. The whole list, and the steps to connect one, are on pages of their own.
 */
export const OtherMeansSection = ({ title, processors, instructions }: OtherMeansSectionProps) => {
  const t = useTranslations("dashboard.settings.payments.processors");

  return (
    <SettingsSection
      title={title}
      action={
        processors && (
          // Taller than the title it sits beside: centred on it, not hung from its top.
          <Button
            variant="outline"
            size="sm"
            className="@lg/section:-my-s"
            render={<Link href={PROCESSORS_HREF} />}
          >
            {t("seeAll")}
          </Button>
        )
      }
    >
      <div className="grid grid-cols-2 gap-m @xl/section:grid-cols-4">
        {processors?.slice(0, PROCESSORS_SHOWN).map((processor) => (
          <ProcessorTile key={processor.key} processor={processor} />
        ))}
        <DirectPaymentTile instructions={instructions} />
      </div>
    </SettingsSection>
  );
};
