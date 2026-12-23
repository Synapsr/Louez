"use client";

import { type ReactNode, useState } from "react";

import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";

import { AiCreditsOfferBanner } from "@/app/(dashboard)/dashboard/ai-credits/ai-credits-offer-banner";
import { FeatureLockedCard } from "@/app/(dashboard)/dashboard/ai-assistant/feature-locked-card";
import { ReviewBoosterForm } from "@/app/(dashboard)/dashboard/settings/review-booster/review-booster-form";
import { TeamLimitNotice } from "@/app/(dashboard)/dashboard/team/team-limit-notice";
import { PlanLimitsAlert } from "@/app/multi-store/_components/plan-limits-alert";
import { ChatDiscoveryCard } from "@/components/dashboard/ai-chat/chat-discovery-card";
import { ChatErrorBanner } from "@/components/dashboard/ai-chat/chat-error-banner";
import { BlurOverlay, LimitBanner, UpgradeModal } from "@/components/dashboard/upgrade-modal";
import type { StorePlanLimit } from "@/lib/dashboard/multi-store-metrics";

const SAMPLE_LIMITS = [
  {
    storeId: "a",
    storeName: "Ar Mor Location",
    limitType: "reservations",
    current: 100,
    limit: 100,
    percentUsed: 100,
  },
  {
    storeId: "b",
    storeName: "2 Roues à Belle-Île",
    limitType: "products",
    current: 46,
    limit: 50,
    percentUsed: 92,
  },
] as unknown as StorePlanLimit[];

/** One upsell, under its name and its anchor; the labels are dev-only, in English. */
const Specimen = ({ id, label, children }: { id: string; label: string; children: ReactNode }) => (
  <section id={id} className="scroll-mt-xxl space-y-l">
    <a href={`#${id}`} className="text-muted-foreground text-body-s font-medium hover:underline">
      {label}
    </a>
    {children}
  </section>
);

export const UpsellGallery = () => {
  const tTeam = useTranslations("dashboard.team");
  const tMulti = useTranslations("dashboard.multiStore");

  return (
    <div className="max-w-3xl space-y-[calc(var(--space-xxl)*2)] pb-xxl">
      <h1 className="text-display-xxs font-heavy">Plan upsells (dev)</h1>

      <Specimen id="banner" label="Limit banner · Reservations, Products, Customers">
        <LimitBanner limitType="reservations" current={100} limit={100} />
      </Specimen>

      <Specimen id="blur" label="Rows past the limit">
        <div className="relative h-80 overflow-hidden corner-l">
          <div className="space-y-m p-l opacity-60 blur-sm">
            {Array.from({ length: 5 }, (_, index) => (
              <div key={index} className="bg-card edge-s h-14 corner-l" />
            ))}
          </div>
          <BlurOverlay limitType="reservations" />
        </div>
      </Specimen>

      <Specimen id="advisor" label="Web advisor / voice agent locked">
        <FeatureLockedCard variant="advisor" />
      </Specimen>

      <Specimen id="assistant" label="AI assistant locked (row, then the copilot's panel)">
        <FeatureLockedCard variant="assistant" />
        <div className="bg-card edge-s w-80 corner-l p-xl">
          <FeatureLockedCard variant="assistant" layout="stacked" />
        </div>
      </Specimen>

      <Specimen id="review" label="Review booster locked">
        <ReviewBoosterForm
          // The locked state reads nothing from the store.
          store={{} as never}
          hasFeatureAccess={false}
          googlePlacesConfigured
          hasAutomationAccess={false}
          automationIsExtra={false}
          planSlug="pay_as_you_go"
          storeLocale="fr"
        />
      </Specimen>

      <Specimen id="team" label="Team: no members on the plan, then Pro's cap">
        <div className="@container/team space-y-l">
          <div className="bg-muted p-xl corner-l">
            <TeamLimitNotice
              title={tTeam("featureNotAvailable")}
              description={tTeam("featureNotAvailableDescription")}
              inAppDescription={tTeam("featureNotAvailableDescriptionInApp")}
              actionLabel={tTeam("upgradeToPro")}
              plan="pro"
            />
          </div>
          <div className="bg-muted p-xl corner-l">
            <TeamLimitNotice
              title={tTeam("limitReachedTitle")}
              description={tTeam("limitReachedDescription", { current: 2, limit: 2 })}
              inAppDescription={tTeam("limitReachedDescriptionInApp", { current: 2, limit: 2 })}
              actionLabel={tTeam("upgradeForMore")}
              plan="ultra"
            />
          </div>
        </div>
      </Specimen>

      <Specimen id="chat" label="AI chat: discovery row, then the day's cap">
        <ChatDiscoveryCard variant="voice" hasAccess={false} />
        <ChatErrorBanner
          message="Vous avez utilisé tous vos messages du jour."
          limitKind="day"
          canUpgrade
        />
      </Specimen>

      <Specimen id="credits" label="AI credits offer">
        <AiCreditsOfferBanner offer={{ slug: "ultra", name: "Ultra", monthlyCredits: 1500 }} />
      </Specimen>

      <Specimen id="multi" label="Multi-store limits">
        <PlanLimitsAlert
          limits={SAMPLE_LIMITS}
          translations={{
            title: tMulti("limits.title"),
            description: tMulti("limits.description", { count: SAMPLE_LIMITS.length }),
            products: tMulti("limits.products"),
            reservationsPerMonth: tMulti("limits.reservations"),
            customers: tMulti("limits.customers"),
            upgrade: tMulti("limits.upgrade"),
          }}
        />
      </Specimen>

      <Specimen id="dialog" label="Limit dialog (open it from here)">
        <LimitDialogLauncher />
      </Specimen>
    </div>
  );
};

const LimitDialogLauncher = () => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        Open the limit dialog
      </Button>
      <UpgradeModal
        open={open}
        onOpenChange={setOpen}
        limitType="reservations"
        currentCount={100}
        limit={100}
      />
    </>
  );
};
