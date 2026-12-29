"use client";

import { useTranslations } from "next-intl";

import { PROCESSOR_MANIFESTS } from "@louez/payments/manifests";

import { CatalogTile } from "@/components/dashboard/catalog-tile";
import { useStoreCurrency } from "@/contexts/store-context";

import { useMeansLabel } from "./use-means-label";
import {
  processorHref,
  processorLogo,
  type ProcessorUse,
  type StoreProcessor,
} from "./util.payment-processors";

interface ProcessorTileProps {
  processor: StoreProcessor;
  inUse?: boolean;
  /** What the store looks for one for. */
  use?: ProcessorUse;
  /** Says which ones Louez has not taken a real payment with yet. */
  showStage?: boolean;
}

/** A processor the store can use: its mark, what customers pay with, and whether it runs. */
export const ProcessorTile = ({
  processor,
  inUse = false,
  use = "payments",
  showStage = false,
}: ProcessorTileProps) => {
  const t = useTranslations("dashboard.settings.payments.processors");
  const meansOf = useMeansLabel(useStoreCurrency());
  const { key, name, connection } = processor;

  return (
    <CatalogTile
      href={processorHref(key, use)}
      logo={processorLogo(key)}
      logoFill
      name={name}
      description={meansOf(key)}
      badge={
        showStage && PROCESSOR_MANIFESTS[key].beta
          ? { label: t("beta"), variant: "secondary" }
          : undefined
      }
      status={
        inUse
          ? { label: t(use === "deposits" ? "deposits.inUse" : "inUse") }
          : connection
            ? { label: t("connected") }
            : undefined
      }
    />
  );
};
