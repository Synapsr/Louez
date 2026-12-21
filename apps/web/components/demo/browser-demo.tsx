"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Activity, lazy, Suspense, useState } from "react";
import { ArrowLeft, ArrowRight, CheckCircle } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { DemoCheckoutCart } from "@/lib/landing-demos/cart";
import { useBrowserDemoAnalytics } from "./use-browser-demo-analytics";
import type { DemoSignupPlacement } from "@/lib/demo/browser-attribution";
import { DemoBanner } from "./demo-banner";

import {
  Button,
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
  TooltipProvider,
} from "@louez/ui";
import { Spinner } from "@louez/ui/components/spinner";

import type { ReservationStatus } from "@/app/(dashboard)/dashboard/reservations/reservations-types";
import type { DashboardSceneExit } from "@/components/landing-demos/dashboard-scene-frame";
import { PlanningScene, ReservationScene } from "@/components/landing-demos/demo-scene-loaders";
import { StorefrontProductDemo } from "@/components/landing-demos/features/storefront-product-demo";
import { CartPeriodSummary } from "@/components/storefront/cart/cart-period-summary";
import { StoreProvider } from "@/contexts/store-context";
import { useFormatMoney } from "@/hooks/use-format-money";
import type { BrowserCatalog } from "@/lib/demo/browser-catalog";
import type { DemoVerticalKey } from "@/lib/demo/verticals/types";
import {
  DEMO_RULES,
  type DemoBooking,
  getDemoReservationItems,
} from "@/lib/landing-demos/fixtures";
import { ContractDownloadContext } from "@/lib/document-previews/contract-download-context";
import { getDemoCustomer } from "@/lib/landing-demos/reservations";

type Props = { catalog: BrowserCatalog; period: DemoBooking["period"]; trade: DemoVerticalKey };
type Detail = { index: number; booking: DemoBooking; status: ReservationStatus };
type Screen = "shop" | "checkout" | "confirmed" | "dashboard" | "list" | "detail";

const BrowserCheckout = lazy(() => import("./browser-checkout"));

const DemoConfirmation = ({
  catalog,
  booking,
  onBack,
  onNext,
}: {
  catalog: BrowserCatalog;
  booking: DemoBooking;
  onBack: () => void;
  onNext: () => void;
}) => {
  const t = useTranslations();
  const money = useFormatMoney();
  const customer = getDemoCustomer(0);
  const summary = getDemoReservationItems(booking, undefined, catalog.products);
  return (
    <main className="min-h-0 flex-1 overflow-y-auto p-xl">
      <div className="mx-auto flex max-w-md flex-col gap-xl py-xxl sm:py-12">
        <h1 className="flex items-center gap-m text-display-xs font-heavy" aria-live="polite">
          <CheckCircle aria-hidden className="shrink-0 text-success" />
          {t("demo.browser.confirmed")}
        </h1>
        <div className="space-y-xl corner-xl edge-s bg-card p-xl text-body-m">
          <div className="flex items-start justify-between gap-m">
            <div>
              <p className="font-medium">
                {customer.firstName} {customer.lastName}
              </p>
              <p className="text-muted-foreground">{customer.email}</p>
            </div>
            <span className="text-muted-foreground">#1042</span>
          </div>
          <CartPeriodSummary
            period={{
              startDate: booking.period.start.toISOString(),
              endDate: booking.period.end.toISOString(),
            }}
          />
          {summary.items?.map((item) => (
            <div className="flex justify-between gap-m" key={item.id}>
              <span>
                {item.quantity} × {item.product?.name}
              </span>
              <span className="shrink-0">{money(Number(item.totalPrice))}</span>
            </div>
          ))}
          <div className="flex justify-between gap-m text-muted-foreground">
            <span>{t("storefront.cart.depositHold")}</span>
            <span className="shrink-0">{money(Number(summary.depositAmount))}</span>
          </div>
          <div className="flex justify-between gap-m edge-t-s pt-l font-medium">
            <span>{t("storefront.cart.total")}</span>
            <span>{money(Number(summary.subtotalAmount))}</span>
          </div>
        </div>

        <div className="space-y-xs">
          <h2 className="text-body-l font-medium">{t("demo.ownerSide.title")}</h2>
          <p className="text-body-m text-muted-foreground">{t("demo.ownerSide.description")}</p>
        </div>

        <Button size="lg" onClick={onNext}>
          {t("demo.ownerSide.cta")} <ArrowRight aria-hidden />
        </Button>
        <Button variant="tertiary" onClick={onBack}>
          <ArrowLeft aria-hidden />
          {t("demo.banner.openStorefront")}
        </Button>
      </div>
    </main>
  );
};

export const BrowserDemo = ({ catalog, period, trade }: Props) => {
  const locale = useLocale();
  const signupUrl = `/signup?locale=${locale}`;
  const track = useBrowserDemoAnalytics(trade);
  const t = useTranslations("demo");
  const reservations = useTranslations("dashboard.reservations");
  // Dashboard badges must never read the signed-in store or share its cache.
  const [queries] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { enabled: false, gcTime: Infinity, retry: false } },
      }),
  );
  const [cartVersion, setCartVersion] = useState(0);
  const [screen, setScreen] = useState<Screen>("shop");
  const [prompt, setPrompt] = useState<"create" | "contract" | "page" | null>(null);
  const [draft, setDraft] = useState<DemoCheckoutCart | null>(null);
  const [booking, setBooking] = useState<DemoBooking>({
    period,
    productIndex: 0,
    quantity: 1,
    unitPrice: Number(catalog.products[0].price),
    selected: {},
  });
  const [status, setStatus] = useState<"confirmed" | "ongoing" | "completed">("confirmed");
  const [detail, setDetail] = useState<Detail | null>(null);
  const owner = screen === "list" || screen === "dashboard" || screen === "detail";
  const signupClick = (placement: DemoSignupPlacement) =>
    track({
      event: "demo_signup_clicked",
      placement,
      from: owner ? "dashboard" : "storefront",
      screen,
    });
  const signup = (placement: DemoSignupPlacement) => (
    <Button
      render={
        <a
          href={signupUrl}
          onClick={() => signupClick(placement)}
          onAuxClick={(event) => {
            if (event.button === 1) signupClick(placement);
          }}
        />
      }
    >
      {t("banner.signup")}
    </Button>
  );
  const showPrompt = (reason: "contract" | "create" | "page") => {
    track({ event: "demo_step", step: "signup_prompt_shown", prompt: reason });
    setPrompt(reason);
  };
  const dismissPrompt = () => {
    if (prompt) track({ event: "demo_step", step: "signup_prompt_dismissed", prompt });
    setPrompt(null);
  };
  const openStorefront = (from: "banner" | "dashboard") => {
    track({ event: "demo_step", step: "storefront_opened", from });
    setScreen("shop");
  };
  // The dashboard's other pages, its creation forms and its account menu stay for a real store.
  const leaveOwner = (exit: DashboardSceneExit) =>
    exit === "storefront" ? openStorefront("dashboard") : showPrompt(exit);
  const openOwner = (from: "banner" | "confirmation") => {
    track({
      event: "demo_step",
      step: "dashboard_opened",
      from,
      view: cartVersion > 0 ? "detail" : "list",
    });
    if (cartVersion > 0) {
      track({ event: "demo_step", step: "reservation_opened", from: "simulation" });
    }
    setDetail(null);
    setScreen(cartVersion > 0 ? "detail" : "list");
  };
  return (
    <QueryClientProvider client={queries}>
      <ContractDownloadContext.Provider value={() => showPrompt("contract")}>
        <TooltipProvider>
          <StoreProvider
            storeId="demo-store"
            storeName={catalog.name}
            storeSlug={trade}
            role="owner"
            currency="EUR"
            timezone="Europe/Paris"
            basePath=""
            periodRules={DEMO_RULES}
          >
            {/* The dashboard scrolls the document on a phone, as the real one: its header
                sticks and its tab bar stays at the foot of the screen. */}
            <div
              className={
                owner
                  ? "flex flex-col max-md:min-h-svh md:h-dvh md:overflow-hidden"
                  : "flex h-dvh flex-col overflow-hidden"
              }
            >
              <DemoBanner
                signupUrl={signupUrl}
                loginUrl={`/login?locale=${locale}`}
                pickerUrl={`/demo?locale=${locale}`}
                owner={owner}
                onSwitch={() => {
                  if (!owner) return openOwner("banner");
                  openStorefront("banner");
                }}
                onSignup={() => signupClick("banner")}
                onExit={() => track({ event: "demo_exited", screen })}
                onChangeTrade={() => track({ event: "demo_step", step: "change_trade" })}
              />
              <Activity mode={screen === "shop" ? "visible" : "hidden"}>
                <div className="min-h-0 flex-1">
                  <StorefrontProductDemo
                    key={cartVersion}
                    period={booking.period}
                    variant="product"
                    catalog={catalog}
                    onShopStep={(step) => track({ event: "demo_step", step })}
                    onCheckout={(next) => {
                      track({
                        event: "demo_step",
                        step: "checkout_started",
                        quantity: next.summary.count,
                      });
                      setDraft(next);
                      setScreen("checkout");
                    }}
                  />
                </div>
              </Activity>
              {draft && screen === "checkout" && (
                <Suspense
                  fallback={
                    <div className="grid flex-1 place-items-center">
                      <Spinner />
                    </div>
                  }
                >
                  <BrowserCheckout
                    cart={draft}
                    storeName={catalog.name}
                    onBack={() => setScreen("shop")}
                    onConfirm={() => track({ event: "demo_step", step: "checkout_confirm" })}
                    onPaid={() => {
                      track({
                        event: "demo_step",
                        step: "booking_created",
                        quantity: draft.summary.count,
                      });
                      setCartVersion((v) => v + 1);
                      setBooking(draft.booking);
                      setDraft(null);
                      setStatus("confirmed");
                      setScreen("confirmed");
                    }}
                  />
                </Suspense>
              )}
              {screen === "confirmed" && (
                <DemoConfirmation
                  catalog={catalog}
                  booking={booking}
                  onBack={() => setScreen("shop")}
                  onNext={() => openOwner("confirmation")}
                />
              )}
              {owner && (
                <div className="flex flex-1 flex-col [--demo-banner-h:2.5rem] max-md:[&>.dashboard]:min-h-[calc(100svh-2.5rem)] md:min-h-0 md:[&>.dashboard]:h-full [&_[data-slot=sidebar-container]]:top-10 [&_[data-slot=sidebar-container]]:h-[calc(100svh-2.5rem)]">
                  <Suspense
                    fallback={
                      <div className="grid flex-1 place-items-center">
                        <Spinner />
                      </div>
                    }
                  >
                    {screen === "detail" ? (
                      <ReservationScene
                        catalog={catalog}
                        reservationIndex={detail?.index ?? 0}
                        booking={detail?.booking ?? booking}
                        period={detail?.booking.period ?? booking.period}
                        status={detail?.status ?? status}
                        onNavigate={(target) => {
                          const view = target === "dashboard" ? "dashboard" : "list";
                          track({ event: "demo_step", step: "owner_view_changed", view });
                          setScreen(view);
                        }}
                        onLeave={leaveOwner}
                      >
                        {!detail && (
                          <div
                            className="mb-xl flex flex-wrap items-center justify-between gap-m corner-xl bg-muted p-l text-body-m"
                            aria-live="polite"
                          >
                            <span className="min-w-0 flex-1 basis-48">
                              {status === "completed" ? (
                                <>
                                  <strong>{t("browser.finished")}</strong> · {t("browser.account")}
                                </>
                              ) : status === "confirmed" ? (
                                t("browser.confirmed")
                              ) : (
                                reservations("itemsPickedUp")
                              )}
                            </span>
                            {status === "completed" ? (
                              signup("completed")
                            ) : (
                              <Button
                                onClick={() => {
                                  track({
                                    event: "demo_step",
                                    step: status === "confirmed" ? "pickup" : "return",
                                  });
                                  setStatus(status === "confirmed" ? "ongoing" : "completed");
                                }}
                              >
                                {t(status === "confirmed" ? "browser.pickup" : "browser.return")}
                                <ArrowRight aria-hidden />
                              </Button>
                            )}
                          </div>
                        )}
                      </ReservationScene>
                    ) : (
                      <PlanningScene
                        catalog={catalog}
                        period={booking.period}
                        booking={booking}
                        firstStatus={status}
                        initialView={screen === "dashboard" ? "dashboard" : "list"}
                        onLeave={leaveOwner}
                        onViewChange={(view) =>
                          track({ event: "demo_step", step: "owner_view_changed", view })
                        }
                        onOpenReservation={(index, selected, _, selectedStatus) => {
                          track({
                            event: "demo_step",
                            step: "reservation_opened",
                            from: index === 0 && cartVersion > 0 ? "simulation" : "example",
                          });
                          setDetail(
                            index === 0
                              ? null
                              : { index, booking: selected, status: selectedStatus },
                          );
                          setScreen("detail");
                        }}
                      />
                    )}
                  </Suspense>
                </div>
              )}
              <Dialog
                open={prompt !== null}
                onOpenChange={(open) => {
                  if (!open) dismissPrompt();
                }}
              >
                <DialogPopup>
                  <DialogHeader>
                    <DialogTitle>
                      {prompt === "page"
                        ? t("banner.signup")
                        : reservations(
                            prompt === "contract"
                              ? "actions.downloadContract"
                              : "createReservation",
                          )}
                    </DialogTitle>
                    <DialogDescription>{t("browser.account")}</DialogDescription>
                  </DialogHeader>
                  <DialogFooter>
                    <Button variant="tertiary" onClick={dismissPrompt}>
                      {t("browser.continue")}
                    </Button>
                    {prompt && signup(prompt)}
                  </DialogFooter>
                </DialogPopup>
              </Dialog>
            </div>
          </StoreProvider>
        </TooltipProvider>
      </ContractDownloadContext.Provider>
    </QueryClientProvider>
  );
};
