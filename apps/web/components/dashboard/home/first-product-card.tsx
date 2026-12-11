"use client";

import { useState } from "react";

import Link from "next/link";

import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";

import { ConnectAgentDialog } from "@/components/agent-connections/connect-agent-dialog";
import type { McpEndpoint } from "@/lib/agent-connections/mcp-endpoint";

import { HomeOfferTile } from "./home-offer-tile";
import { FirstProductVignette } from "./home-offer-vignettes";

interface FirstProductCardProps {
  /** Where an assistant connects, when the home still offers one; null otherwise. */
  assistant: McpEndpoint | null;
  className?: string;
}

/**
 * The home's next step while the store has nothing to rent: "Ajouter un
 * produit" (short, so the second button fits beside it on a half-width card)
 * and, while the home offers one, letting an AI assistant set the store up
 * instead.
 */
export const FirstProductCard = ({ assistant, className }: FirstProductCardProps) => {
  const t = useTranslations("dashboard.home");
  const tProducts = useTranslations("dashboard.products");
  const [guideOpen, setGuideOpen] = useState(false);

  return (
    <>
      <HomeOfferTile
        tone="louez"
        vignette={<FirstProductVignette />}
        title={t("nextStep.firstProduct.title")}
        text={t("nextStep.firstProduct.text")}
        actions={
          <>
            <Button size="sm" render={<Link href="/dashboard/products/new" />}>
              {tProducts("addProduct")}
            </Button>
            {assistant && (
              <Button size="sm" variant="ghost" onClick={() => setGuideOpen(true)}>
                {t("nextStep.firstProduct.withAssistant")}
              </Button>
            )}
          </>
        }
        className={className}
      />
      {assistant && (
        <ConnectAgentDialog
          open={guideOpen}
          onOpenChange={setGuideOpen}
          mcpUrl={assistant.mcpUrl}
          oauthAvailable={assistant.oauthAvailable}
        />
      )}
    </>
  );
};
