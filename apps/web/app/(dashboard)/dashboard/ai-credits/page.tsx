import { redirect } from "next/navigation";
import { connection } from "next/server";

import { getTranslations } from "next-intl/server";

import { AiCreditsTopupBanners } from "@/components/dashboard/ai-credits-topup-banners";
import { AiCreditsTopupHost } from "@/components/dashboard/ai-credits-topup-host";
import { nextAiCreditsOffer } from "@/components/dashboard/ai-credits/util.ai-credits-offer";
import { SettingsPageShell } from "@/components/dashboard/settings-page-shell";
import {
  getAiCreditDebitHistory,
  getAiCreditHistory,
  getAiCreditUsageSummary,
  getAiCreditsInfo,
  microToCredits,
} from "@/lib/ai/advisor/credits";
import {
  getImageBgRemovalCredits,
  getImageEnhanceCredits,
  getNumberRentalCredits,
  getPhoneCreditsPerMinute,
} from "@/lib/ai/pricing";
import { getStorePlan } from "@/lib/plan-limits";
import { areAiCreditsEnabled, getAiCreditPackages, getAiCreditsOffers } from "@/lib/plans";
import { getImageFiles } from "@/lib/storage/files";
import { getCurrentStore } from "@/lib/store-context";
import { hasStripeCustomer } from "@/lib/stripe/subscriptions";
import { DEFAULT_STORE_THEME, type StoreThemeInput } from "@/lib/theme/util.store-theme";

import { AiCreditsAutoTopup } from "./ai-credits-auto-topup";
import { AiCreditsHistory, type AiCreditsHistoryTab } from "./ai-credits-history";
import { AiCreditsPerks } from "./ai-credits-perks";
import { AiCreditsPlanCard } from "./ai-credits-plan-card";
import { AiCreditsPrepaidCard } from "./ai-credits-prepaid-card";
import { AiCreditsRecap } from "./ai-credits-recap";
import { getMonthSpendByUse } from "./month-spend-by-use";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

const USAGE_PAGE_SIZE = 20;
/** Enough purchase rows to both fill the tab and tell a newcomer from a customer. */
const PURCHASE_HISTORY_LIMIT = 30;

/**
 * The AI wallet's own page, one card per section: what the plan includes
 * this month (or the plan that would include credits), the prepaid credits
 * with the page's one "Recharge" and automatic recharge, what credits unlock
 * and what each use brought back, then the history, headed by this month's
 * spend per use. Extracted from the assistant page because credits are
 * shared by every AI surface (storefront advisor, voice agent, number rental,
 * product-image enhancement) — not by the assistant alone.
 *
 * Cloud-only: when the operator has not enabled the paid credit layer, the page
 * does not exist and sends the merchant back to the assistant.
 */
export default async function AiCreditsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; tab?: string; topup?: string }>;
}) {
  await connection();

  if (!areAiCreditsEnabled()) {
    redirect("/dashboard/ai-assistant");
  }

  const store = await getCurrentStore();
  if (!store) {
    redirect("/onboarding");
  }

  const [{ page: pageParam, tab: tabParam, topup }, t] = await Promise.all([
    searchParams,
    getTranslations("dashboard.aiCredits"),
  ]);

  const parsedPage = Number(pageParam);
  const page = Number.isFinite(parsedPage) && parsedPage > 1 ? Math.trunc(parsedPage) : 1;
  const tab: AiCreditsHistoryTab = tabParam === "purchases" ? "purchases" : "usage";

  const packages = getAiCreditPackages();
  const canTopup = packages.length > 0;

  const plan = await getStorePlan(store.id);
  const [info, purchases, debits, summary, spend, hasBillingCustomer] = await Promise.all([
    getAiCreditsInfo(store.id, plan),
    getAiCreditHistory(store.id, PURCHASE_HISTORY_LIMIT),
    getAiCreditDebitHistory(store.id, { page, pageSize: USAGE_PAGE_SIZE }),
    getAiCreditUsageSummary(store.id),
    getMonthSpendByUse(store.id),
    // A database read (never Stripe): whether automatic recharge has a
    // customer to charge yet. On doubt, no "no card saved" note.
    canTopup ? hasStripeCustomer(store.id).catch(() => true) : true,
  ]);

  const voiceCreditsPerMinute = getPhoneCreditsPerMinute();
  const numberRentalCredits = getNumberRentalCredits();

  const monthlyIncludedCredits =
    info.monthlyIncludedMicro === null ? null : microToCredits(info.monthlyIncludedMicro);
  const monthlyRemainingCredits =
    info.monthlyRemainingMicro === null ? null : microToCredits(info.monthlyRemainingMicro);
  const prepaidCredits = microToCredits(info.prepaidBalanceMicro);
  const totalCredits =
    monthlyRemainingCredits === null ? null : monthlyRemainingCredits + prepaidCredits;

  // A merchant who has never bought a pack AND never burned a credit gets the
  // pitch instead of an empty receipt.
  const hasPurchased = purchases.some((row) => row.type === "topup" || row.type === "auto_topup");
  const isNewcomer = !hasPurchased && debits.total === 0;
  const imageFiles = getImageFiles();
  const usageRows = await Promise.all(
    debits.rows.map(async (row) => ({
      id: row.id,
      kind: row.kind,
      conversationId: row.conversationId,
      imageUrl: row.imageKey ? await imageFiles.url(row.imageKey) : null,
      credits: microToCredits(row.creditsMicro),
      audioSeconds: row.audioSeconds,
      createdAt: row.createdAt.toISOString(),
    })),
  );

  const spentThisMonth = microToCredits(summary.creditsMicro);
  // The plan to suggest when one includes more monthly credits than the store's.
  const aiOffers = getAiCreditsOffers();
  const upgrade = nextAiCreditsOffer(plan.features.aiCreditsPerMonth, aiOffers);
  const balance = { totalCredits, monthlyIncludedCredits, monthlyRemainingCredits, prepaidCredits };

  // The advisor tile's miniature wears the storefront's own colors and logo,
  // as the advisor's settings preview picks them.
  const theme: StoreThemeInput = store.theme ?? DEFAULT_STORE_THEME;
  const logoUrl = theme.mode === "dark" && store.darkLogoUrl ? store.darkLogoUrl : store.logoUrl;

  return (
    <SettingsPageShell
      title={t("page.title")}
      titleLevel="h1"
      description={t("page.subtitle")}
      width="wide"
    >
      <AiCreditsTopupBanners topup={topup} />

      <AiCreditsTopupHost
        packages={packages}
        voiceCreditsPerMinute={voiceCreditsPerMinute > 0 ? voiceCreditsPerMinute : null}
        numberRentalCredits={numberRentalCredits > 0 ? numberRentalCredits : null}
        upgrade={upgrade}
      />

      {/* One column of sections: the plan, the prepaid wallet, what credits
          unlock, then the ledgers. */}
      <div className="@container/credits">
        <div className="flex flex-col gap-xl sm:gap-xxl">
          <AiCreditsPlanCard balance={balance} upgrade={upgrade} />

          <AiCreditsPrepaidCard
            balance={balance}
            hasPurchased={hasPurchased}
            isNewcomer={isNewcomer}
            justRecharged={topup === "success"}
            canTopup={canTopup}
            spentThisMonth={spentThisMonth}
            autoTopup={
              // An unlimited month never runs out: nothing to refill.
              canTopup && monthlyIncludedCredits !== null ? (
                <AiCreditsAutoTopup
                  enabled={info.autoTopupEnabled}
                  thresholdCredits={
                    info.autoTopupThresholdMicro ? microToCredits(info.autoTopupThresholdMicro) : 0
                  }
                  packIndex={
                    info.autoTopupCredits === null
                      ? null
                      : packages.findIndex(
                          (pack) =>
                            pack.credits === info.autoTopupCredits &&
                            pack.priceCents === info.autoTopupPriceCents,
                        )
                  }
                  packages={packages}
                  hasBillingCustomer={hasBillingCustomer}
                />
              ) : null
            }
          />

          <AiCreditsPerks
            advisorEnabled={Boolean(store.aiAdvisorSettings?.enabled)}
            voiceEnabled={Boolean(store.aiPhoneSettings?.enabled)}
            photoCredits={getImageEnhanceCredits()}
            bgRemovalCredits={getImageBgRemovalCredits()}
            voiceCreditsPerMinute={voiceCreditsPerMinute}
            numberRentalCredits={numberRentalCredits}
            advisorPreview={{
              storeName: store.name,
              logoUrl,
              primaryColor: theme.primaryColor,
              welcomeMessage: store.aiAdvisorSettings?.welcomeMessage?.trim() || null,
            }}
          />

          <AiCreditsHistory
            tab={tab}
            page={page}
            pageSize={USAGE_PAGE_SIZE}
            usageTotal={debits.total}
            usage={usageRows}
            recap={isNewcomer ? null : <AiCreditsRecap credits={spentThisMonth} spend={spend} />}
            purchases={purchases.map((row) => ({
              id: row.id,
              type: row.type,
              credits: microToCredits(row.creditsMicro),
              amountCents: row.amountCents,
              currency: row.currency,
              status: row.status,
              createdAt: row.createdAt.toISOString(),
            }))}
          />
        </div>
      </div>
    </SettingsPageShell>
  );
}
