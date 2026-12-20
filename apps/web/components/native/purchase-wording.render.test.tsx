import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";

import { defaultReviewBoosterSettings } from "@louez/validations";

import { NativeAppProvider } from "@/components/native/native-app-provider";
import { BROWSER_CONTEXT, type NativeAppContext } from "@/lib/native/app-context";
import { mount } from "@/lib/testing/dom";
import messages from "@/messages/en.json";

// Inside the Louez app a locked feature or a spent balance is stated as it
// is: no word of upgrading, unlocking, a plan to take or credits to top up
// (lib/native/purchases.ts). A browser keeps the way to the plan.

mock.module("next/navigation", {
  namedExports: { useRouter: () => ({ refresh: () => {}, push: () => {} }) },
});
// Styles the loader cannot read; their class names do not matter here.
for (const cssModule of [
  "@/components/dashboard/ai-mascot/ai-mascot.module.css",
  "@/components/dashboard/ultra/ultra-look.module.css",
]) {
  mock.module(cssModule, { defaultExport: {} });
}
mock.module("@/app/(dashboard)/dashboard/settings/review-booster/actions", {
  namedExports: {
    updateReviewBoosterSettings: async () => ({}),
    updateReviewBoosterTemplate: async () => ({}),
  },
});

const IN_APP: NativeAppContext = {
  isNativeApp: true,
  platform: "ios",
  appVersion: "1.0.0",
  protocolVersion: 1,
};

/** What the app must never say of a limit. */
const PURCHASE_WORDS = /upgrade|unlock|top[- ](them )?up|recharge|\bPro\b|\bUltra\b|subscription/i;
/** The app's one neutral line in a purchase's place (PlanManagedOutsideNotice). */
const NEUTRAL_NOTICE = messages.nativeApp.planManagedOutside;

let FeatureLockedCard: typeof import("@/app/(dashboard)/dashboard/ai-assistant/feature-locked-card").FeatureLockedCard;
let ProductImageCreditsAlert: typeof import("@/app/(dashboard)/dashboard/products/components/product-image-credits-hint").ProductImageCreditsAlert;
let ReviewBoosterForm: typeof import("@/app/(dashboard)/dashboard/settings/review-booster/review-booster-form").ReviewBoosterForm;
let MultiStoreLocked: typeof import("@/app/multi-store/_components/multi-store-locked").MultiStoreLocked;
let ReeentIntroProvider: typeof import("@/app/(dashboard)/onboarding/_lib/reeent-intro-context").ReeentIntroProvider;
let useReeentIntroSlides: typeof import("@/app/(dashboard)/onboarding/_lib/use-reeent-intro-slides").useReeentIntroSlides;

before(async () => {
  ({ FeatureLockedCard } =
    await import("@/app/(dashboard)/dashboard/ai-assistant/feature-locked-card"));
  ({ ProductImageCreditsAlert } =
    await import("@/app/(dashboard)/dashboard/products/components/product-image-credits-hint"));
  ({ ReviewBoosterForm } =
    await import("@/app/(dashboard)/dashboard/settings/review-booster/review-booster-form"));
  ({ MultiStoreLocked } = await import("@/app/multi-store/_components/multi-store-locked"));
  ({ ReeentIntroProvider } =
    await import("@/app/(dashboard)/onboarding/_lib/reeent-intro-context"));
  ({ useReeentIntroSlides } =
    await import("@/app/(dashboard)/onboarding/_lib/use-reeent-intro-slides"));
});

let unmount: (() => void) | null = null;
afterEach(() => {
  unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

const render = (context: NativeAppContext, children: ReactNode): string => {
  // No garbage collection timer: it would keep the test process alive.
  const queryClient = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  const view = mount(
    <NativeAppProvider value={context}>
      <QueryClientProvider client={queryClient}>
        <NextIntlClientProvider locale="en" messages={messages}>
          {children}
        </NextIntlClientProvider>
      </QueryClientProvider>
    </NativeAppProvider>,
  );
  unmount = view.unmount;
  return view.container.textContent ?? "";
};

const exhaustedCredits = {
  enabled: true,
  enhanceCredits: 5,
  bgRemovalCredits: 1,
  totalCredits: 0,
  isLoading: false,
  isExhausted: true,
  showExhaustedAlert: true,
  dismissExhaustedAlert: () => {},
  batchTargetCount: 0,
};

const reviewStore = {
  id: "store_1",
  slug: "ar-mor",
  name: "Ar Mor",
  reviewBoosterSettings: { ...defaultReviewBoosterSettings, googlePlaceId: "place_1" },
};

const multiStoreTexts = messages.dashboard.multiStore.locked;
const MultiStoreLock = () => (
  <MultiStoreLocked
    title={multiStoreTexts.title}
    description={multiStoreTexts.description}
    inAppDescription={multiStoreTexts.descriptionInApp}
    upgradeLabel={multiStoreTexts.upgrade}
    backLabel={multiStoreTexts.backToStore}
  />
);

const PricingSlide = () => {
  const pricing = useReeentIntroSlides().find((slide) => slide.key === "pricing");
  return <p>{[pricing?.title, ...(pricing?.bullets ?? [])].join(" | ")}</p>;
};
const Pricing = () => (
  <ReeentIntroProvider
    cohort={{ remaining: 10, total: 100 }}
    pricing={{ kind: "legacy" }}
    initialStatus={null}
    initialPhase={0}
  >
    <PricingSlide />
  </ReeentIntroProvider>
);

const SCREENS: Array<{ name: string; screen: () => ReactNode; inApp: string }> = [
  {
    name: "the dashboard assistant's lock",
    screen: () => <FeatureLockedCard variant="assistant" />,
    inApp: messages.dashboard.aiChat.limits.upgradeRequiredInApp,
  },
  {
    name: "the photo credits alert",
    screen: () => <ProductImageCreditsAlert credits={exhaustedCredits} />,
    inApp: messages.dashboard.products.form.aiCreditsExhaustedDescriptionInApp,
  },
  {
    name: "the review booster's lock",
    screen: () => (
      <ReviewBoosterForm
        store={reviewStore}
        hasFeatureAccess={false}
        hasAutomationAccess={false}
        automationIsExtra={false}
        planSlug="start"
        storeLocale="en"
      />
    ),
    inApp: messages.dashboard.settings.reviewBooster.locked.titleInApp,
  },
  {
    name: "the review booster's automation lock",
    screen: () => (
      <ReviewBoosterForm
        store={reviewStore}
        hasFeatureAccess
        hasAutomationAccess={false}
        automationIsExtra={false}
        planSlug="start"
        storeLocale="en"
      />
    ),
    inApp: messages.dashboard.settings.reviewBooster.lockedAutomation.descriptionInApp,
  },
  {
    name: "the multi-store lock",
    screen: () => <MultiStoreLock />,
    inApp: multiStoreTexts.descriptionInApp,
  },
  {
    name: "the onboarding's pricing",
    screen: () => <Pricing />,
    inApp: messages.onboarding.reeent.panel.pricing.quietMonth,
  },
];

for (const { name, screen, inApp } of SCREENS) {
  test(`${name}: a browser names the way to more`, () => {
    assert.match(render(BROWSER_CONTEXT, screen()), PURCHASE_WORDS);
  });

  test(`${name}: the app states it, with no purchase wording`, () => {
    const text = render(IN_APP, screen()).replace(NEUTRAL_NOTICE, "");
    assert.ok(text.includes(inApp), `${name}: ${text}`);
    assert.doesNotMatch(text, PURCHASE_WORDS, text);
  });
}
