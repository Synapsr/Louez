import { redirect } from "next/navigation";
import { connection } from "next/server";

import { getTranslations } from "next-intl/server";

import { cn } from "@louez/utils";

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
import { AiCreditsOfferBanner } from "./ai-credits-offer-banner";
import { AiCreditsPlanCard } from "./ai-credits-plan-card";
import { AiCreditsPrepaidCard } from "./ai-credits-prepaid-card";
import { AiCreditsRecap } from "./ai-credits-recap";
import { getMonthSpendByUse } from "./month-spend-by-use";
import { PlanManagedOutsideNotice } from "@/components/native/plan-managed-outside-notice";
import { getNativeAppContext } from "@/lib/native/app-context.server";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

const USAGE_PAGE_SIZE = 20;
/** Enough purchase rows to both fill the drawer and tell a newcomer from a customer. */
const PURCHASE_HISTORY_LIMIT = 30;

/**
 * The AI wallet's own page: the balance in one frame (what the plan includes
 * this month beside the prepaid credits, the page's one "Recharge", automatic
 * recharge), the plan that would include more, what credits unlock, then the
 * history as two lines, each opening its ledger in a drawer. Extracted from the assistant page because credits are
 * shared by every AI surface (storefront advisor, voice agent, number rental,
 * product-image enhancement) — not by the assistant alone.
 *
 * Cloud-only: when the operator has not enabled the paid credit layer, the page
 * does not exist and sends the merchant back to the assistant.
 */
export default async function AiCreditsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; history?: string; tab?: string; topup?: string }>;
}) {
  await connection();

  if (!areAiCreditsEnabled()) {
    redirect("/dashboard/ai-assistant");
  }

  const store = await getCurrentStore();
  if (!store) {
    redirect("/onboarding");
  }

  const [{ page: pageParam, history: historyParam, tab: legacyTabParam, topup }, t] =
    await Promise.all([searchParams, getTranslations("dashboard.aiCredits")]);

  const parsedPage = Number(pageParam);
  const page = Number.isFinite(parsedPage) && parsedPage > 1 ? Math.trunc(parsedPage) : 1;
  // The history's drawer: open on one ledger, or closed. Older links said
  // `?tab=purchases|usage` (before the drawer): they open the same ledger.
  const historyChoice = historyParam ?? legacyTabParam;
  const history: AiCreditsHistoryTab | null =
    historyChoice === "purchases" || historyChoice === "usage" ? historyChoice : null;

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
  // Inside the Louez app the balance and the ledgers stay; recharges, automatic
  // recharge and plan offers go (lib/native/purchases.ts).
  const purchasesAllowed = !(await getNativeAppContext()).isNativeApp;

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

      {/* One column: the balance, what credits unlock, then the ledgers. */}
      <div className="@container/credits">
        <div className="flex flex-col gap-xl sm:gap-xxl">
          {/* The balance in one frame: the month's credits beside the prepaid
              ones (stacked on a narrow page), automatic recharge under them. */}
          <div className="flex flex-col gap-m">
            <div className="bg-card divide-border/70 min-w-0 divide-y corner-xl edge-s">
              <div
                className={cn(
                  "divide-border/70 grid divide-y",
                  // Pay as you go: no monthly half, the prepaid one takes the row.
                  monthlyIncludedCredits !== 0 &&
                    "@2xl/credits:grid-cols-2 @2xl/credits:divide-x @2xl/credits:divide-y-0",
                )}
              >
                <AiCreditsPlanCard balance={balance} />
                <AiCreditsPrepaidCard
                  balance={balance}
                  hasPurchased={hasPurchased}
                  isNewcomer={isNewcomer}
                  justRecharged={topup === "success"}
                  canTopup={canTopup && purchasesAllowed}
                  spentThisMonth={spentThisMonth}
                />
              </div>
              {/* Whatever the plan: the recharge charges the card off-session as soon
                  as prepaid credits drop under the threshold, so it must always be
                  seen and switchable here, the only screen that controls it. */}
              {canTopup && purchasesAllowed ? (
                <AiCreditsAutoTopup
                  enabled={info.autoTopupEnabled}
                  thresholdCredits={
                    info.autoTopupThresholdMicro === null
                      ? null
                      : microToCredits(info.autoTopupThresholdMicro)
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
                  savedPack={
                    info.autoTopupCredits !== null && info.autoTopupPriceCents !== null
                      ? { credits: info.autoTopupCredits, priceCents: info.autoTopupPriceCents }
                      : null
                  }
                  hasBillingCustomer={hasBillingCustomer}
                />
              ) : null}
            </div>
            {/* A plan with more monthly credits, under the balance it would grow. */}
            {purchasesAllowed ? (
              upgrade && monthlyIncludedCredits !== null && <AiCreditsOfferBanner offer={upgrade} />
            ) : (
              <PlanManagedOutsideNotice />
            )}
          </div>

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
            open={history}
            spentThisMonth={spentThisMonth}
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
