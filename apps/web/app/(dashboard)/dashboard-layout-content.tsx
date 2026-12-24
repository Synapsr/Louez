import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";

import { UiLabelsProvider } from "@louez/ui";

import { BillingReturnToastSlot } from "@/components/dashboard/billing-return-toast-slot";
import { SwRegister } from "@/components/dashboard/sw-register";
import { DialogCielProvider } from "@/components/shared/dialog-ciel-provider";
import { NewVersionNotice } from "@/components/shared/new-version-notice";
import { FromHelloProvider } from "@/components/fromhello-provider";
import { GleapProvider } from "@/components/dashboard/gleap-provider";
import { LagonThemeRoot } from "@/components/dashboard/lagon-theme-root";
import { KlibonTag } from "@/components/klibon-tag";
import { OpenReplayProvider } from "@/components/openreplay-provider";
import { PostHogProvider } from "@/components/posthog-provider";
import { ThemeProvider } from "@/components/theme-provider";

import { createLoginUrl, LOGIN_CALLBACK_PATH_HEADER } from "@/lib/utils/util.url";

import { auth } from "@/lib/auth";
import { isNativeAppRequest } from "@/lib/native/app-context.server";
import { redirectIfPasswordChangeRequired } from "@/lib/password-change";
import { isDemoStoreRow } from "@louez/db/demo-stores";
import { resolveStoreTimezone } from "@/lib/dashboard/util.store-day";
import { getCurrentStore } from "@/lib/store-context";
import { getCurrentPlanSlug } from "@/lib/stripe/subscriptions";

export const DashboardLayoutContent = async ({ children }: { children: React.ReactNode }) => {
  const session = await auth();

  // Redirect to login if not authenticated, to the password change if the
  // session waits on one.
  if (!session?.user) {
    const callbackUrl = (await headers()).get(LOGIN_CALLBACK_PATH_HEADER);
    await redirectIfPasswordChangeRequired(callbackUrl);
    redirect(createLoginUrl(callbackUrl));
  }

  const store = await getCurrentStore();
  const planSlug = store ? await getCurrentPlanSlug(store.id) : null;
  const messages = await getMessages();
  // Every date the dashboard formats is read on the store's clock, not the browser's.
  const timeZone = store ? resolveStoreTimezone(store.settings?.timezone) : undefined;
  // Words for the UI library's own icon buttons (the × of dialogs, chips).
  const tCommon = await getTranslations("common");
  const uiLabels = { close: tCommon("close"), remove: tCommon("remove") };

  // A demo store's visitor (lib/demo) is nobody to identify: no analytics,
  // replay, CRM, support widget or push service worker, only the theme.
  if (isDemoStoreRow(store)) {
    return (
      <NextIntlClientProvider messages={messages} timeZone={timeZone}>
        <UiLabelsProvider labels={uiLabels}>
          <DialogCielProvider>
            <ThemeProvider
              attribute="class"
              defaultTheme="system"
              enableSystem
              disableTransitionOnChange
            >
              <LagonThemeRoot />
              <div className="theme-lagon min-h-screen bg-background text-foreground print:min-h-0">
                {children}
              </div>
              <NewVersionNotice audience="dashboard" />
            </ThemeProvider>
          </DialogCielProvider>
        </UiLabelsProvider>
      </NextIntlClientProvider>
    );
  }

  // Support (Gleap) and the dashboard itself, in a browser as in the Louez app.
  const dashboard = (
    <GleapProvider
      user={
        session.user?.id && session.user?.email
          ? {
              id: session.user.id,
              email: session.user.email,
              name: session.user.name,
            }
          : undefined
      }
      store={
        store
          ? {
              id: store.id,
              name: store.name,
            }
          : undefined
      }
    >
      {/* The back-office art direction (`.theme-lagon`, a historic
        name): stone, ink and Outremer, Inter, line icons in the
        nav (packages/ui/src/styles/globals.css, docs/design/DA.md). */}
      <LagonThemeRoot />
      {/* A page's height on paper: no blank page after a printed sheet. */}
      <div className="theme-lagon bg-background text-foreground min-h-screen print:min-h-0">
        <DialogCielProvider>{children}</DialogCielProvider>
      </div>
      <SwRegister />
      <KlibonTag />
      {/* The return from Stripe Checkout lands in the billing settings. */}
      <BillingReturnToastSlot />
      <NewVersionNotice audience="dashboard" />
    </GleapProvider>
  );

  // The Louez app (lib/native) records no session (OpenReplay) and feeds no CRM
  // (fromHello): the stores ask it to declare every third-party tracker, and its
  // pages share their scripts with the app's bridge.
  const inNativeApp = await isNativeAppRequest();

  return (
    <NextIntlClientProvider messages={messages} timeZone={timeZone}>
      <UiLabelsProvider labels={uiLabels}>
        <PostHogProvider
          user={
            session.user?.id && session.user?.email
              ? {
                  id: session.user.id,
                  email: session.user.email,
                  name: session.user.name,
                }
              : undefined
          }
        >
          <ThemeProvider
            attribute="class"
            defaultTheme="system"
            enableSystem
            disableTransitionOnChange
          >
            {inNativeApp ? (
              dashboard
            ) : (
              <OpenReplayProvider
                surface="dashboard"
                user={
                  session.user?.id && session.user?.email
                    ? {
                        id: session.user.id,
                        email: session.user.email,
                        name: session.user.name,
                      }
                    : undefined
                }
                store={
                  store
                    ? {
                        id: store.id,
                        name: store.name,
                      }
                    : undefined
                }
              >
                <FromHelloProvider
                  user={
                    session.user?.id && session.user?.email
                      ? {
                          id: session.user.id,
                          email: session.user.email,
                          name: session.user.name,
                        }
                      : undefined
                  }
                  store={
                    store
                      ? {
                          name: store.name,
                          slug: store.slug,
                          phone: store.phone,
                          email: store.email,
                          plan: planSlug,
                        }
                      : undefined
                  }
                />
                {dashboard}
              </OpenReplayProvider>
            )}
          </ThemeProvider>
        </PostHogProvider>
      </UiLabelsProvider>
    </NextIntlClientProvider>
  );
};
