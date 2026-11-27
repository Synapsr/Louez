"use client";

import Link from "next/link";

import { ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";
import { ProductSolidIcon } from "@louez/ui/icons";

import { AgentAssistantOption } from "@/components/agent-connections/agent-assistant-option";
import type { McpEndpoint } from "@/lib/agent-connections/mcp-endpoint";

import { HOME_TILE_ACTION_CLASS, HomeOfferTile, HomeTileIconMark } from "./home-offer-tile";

interface FirstProductCardProps {
  /** Where an assistant connects, when the home still offers one; null otherwise. */
  assistant: McpEndpoint | null;
  className?: string;
}

/**
 * The home's next step while the store has nothing to rent: add a product,
 * or let an AI assistant set the store up.
 */
export const FirstProductCard = ({ assistant, className }: FirstProductCardProps) => {
  const t = useTranslations("dashboard.home");

  return (
    <HomeOfferTile
      tone="louez"
      mark={<HomeTileIconMark icon={ProductSolidIcon} />}
      title={t("nextStep.firstProduct.title")}
      text={t("nextStep.firstProduct.description")}
      fullText
      action={
        <Button
          variant="link"
          size="sm"
          className={HOME_TILE_ACTION_CLASS}
          render={<Link href="/dashboard/products/new" />}
        >
          {t("header.cta.addFirstProduct")}
          <ArrowRight />
        </Button>
      }
      className={className}
    >
      {assistant && <AgentAssistantOption {...assistant} className="mt-3" />}
    </HomeOfferTile>
  );
};
