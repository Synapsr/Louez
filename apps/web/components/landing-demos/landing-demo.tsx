"use client";
import type { RentalPeriodValue } from "@/components/storefront/date-picker/core/types";
import { Suspense, useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Pause, Play, RotateCcw } from "lucide-react";
import { Button, TooltipProvider } from "@louez/ui";
import { cn } from "@louez/utils";
import { StoreProvider } from "@/contexts/store-context";
import { usePublicEnv } from "@/components/shared/public-env-provider";
import { DEMO_RULES, type DemoBooking } from "@/lib/landing-demos/fixtures";
import {
  getDemoParentOrigins,
  isFeatureDemoScene,
  type DemoScene,
} from "@/lib/landing-demos/policy";
import { getDemoText } from "@/lib/landing-demos/text";
import { NuqsAdapter } from "nuqs/adapters/next/app";
import type { ReservationStatus } from "@/app/(dashboard)/dashboard/reservations/reservations-types";
import {
  AdvisorScene,
  PlanningScene,
  ReservationScene,
  StorefrontScene,
  loadPlanning,
  loadReservation,
  loadStorefront,
} from "./demo-scene-loaders";
import { DemoSceneReady } from "./demo-scene-ready";
import { FEATURE_DEMOS } from "./feature-demos";
import { FeatureScene } from "./feature-scene";
import { useDemoLocale } from "./use-demo-locale";
import { useParentScroll } from "./use-parent-scroll";
import { getDemoDuration, useDemoPlayback, type AnimatedScene } from "./use-demo-playback";
import "./landing-demo.css";

const scenes: AnimatedScene[] = ["storefront", "planning", "reservation"];
const subscribeMotion = (notify: () => void) => {
  const query = matchMedia("(prefers-reduced-motion: reduce)");
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
};
const reducedMotionSnapshot = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export const LandingDemo = ({
  scene,
  compact,
  initialPeriod,
  poster = false,
}: {
  scene: DemoScene;
  compact: boolean;
  poster?: boolean;
  initialPeriod: RentalPeriodValue;
}) => {
  const publicEnv = usePublicEnv();
  const text = getDemoText(useDemoLocale());
  const [period, setPeriod] = useState(initialPeriod);
  const [booking, setBooking] = useState<DemoBooking>(() => ({
    productIndex: 0,
    quantity: 2,
    selected: {},
    period,
    unitPrice: 20,
  }));
  const [reservationIndex, setReservationIndex] = useState(0);
  const [detail, setDetail] = useState<{
    booking: DemoBooking;
    period: RentalPeriodValue;
    status: ReservationStatus;
  } | null>(null);
  const [planningView, setPlanningView] = useState<"dashboard" | "list">("dashboard");
  const [queryClient] = useState(
    () =>
      // The dashboard frame's badges (AI credits, the bell) must never read a signed-in store.
      new QueryClient({
        defaultOptions: {
          queries: { enabled: false, gcTime: Infinity, retry: false, refetchOnWindowFocus: false },
        },
      }),
  );
  // A feature scene sits at step 0; opening a reservation from it moves to step 2 like the rest.
  const featureScene = isFeatureDemoScene(scene) ? scene : null;
  const homeStep = scene === "planning" ? 1 : scene === "reservation" ? 2 : 0;
  const [step, setStep] = useState(homeStep);
  const [cycle, setCycle] = useState(0);
  const [paused, setPaused] = useState(false);
  const [readyScene, setReadyScene] = useState<AnimatedScene | null>(null);
  const [hovered, setHovered] = useState(false);
  const [keyboard, setKeyboard] = useState(false);
  const [parentVisible, setParentVisible] = useState(false);
  const [pageVisible, setPageVisible] = useState(true);
  const [embedded, setEmbedded] = useState(true);
  const [parentOrigin, setParentOrigin] = useState<string | null>(null);
  const [scrollPage, setScrollPage] = useState(false);
  useParentScroll(scrollPage, parentOrigin);
  const reduced = useSyncExternalStore(subscribeMotion, reducedMotionSnapshot, () => true);
  const currentScene: AnimatedScene =
    scene === "advisor"
      ? "advisor"
      : featureScene && step === 0
        ? featureScene
        : (scenes[step] ?? "storefront");
  const actor = isFeatureDemoScene(currentScene)
    ? FEATURE_DEMOS[currentScene].actor
    : currentScene === "storefront" || currentScene === "advisor"
      ? "customer"
      : "owner";
  const sceneReady = readyScene === currentScene;
  const running =
    !poster &&
    sceneReady &&
    parentVisible &&
    pageVisible &&
    !hovered &&
    !keyboard &&
    !paused &&
    !reduced;
  const reset = useCallback(() => {
    setCycle((value) => value + 1);
    setStep(homeStep);
  }, [homeStep]);
  const finish = () => {
    setPlanningView("dashboard");
    if (scene === "rental") setStep((value) => (value + 1) % 3);
    else setStep(homeStep);
    setCycle((value) => value + 1);
  };
  const { cursorRef, phase, readElapsed } = useDemoPlayback({
    scene: currentScene,
    cycle,
    running,
    onFinish: finish,
  });

  useEffect(() => {
    if (scene !== "rental" || !running) return;
    const preload =
      currentScene === "storefront"
        ? loadPlanning
        : currentScene === "planning"
          ? loadReservation
          : loadStorefront;
    const timer = window.setTimeout(() => {
      void preload().catch(() => undefined);
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [scene, currentScene, running]);

  useEffect(() => {
    const standalone = window.parent === window;
    setEmbedded(!standalone);
    setParentVisible(standalone);
    const allowed = getDemoParentOrigins(
      publicEnv.NEXT_PUBLIC_APP_DOMAIN,
      process.env.NODE_ENV === "development",
      publicEnv.NEXT_PUBLIC_LOUEZ_DEMO_PARENT_ORIGINS,
    );
    const receive = (event: MessageEvent<unknown>) => {
      if (event.source !== window.parent || !allowed.includes(event.origin)) return;
      const data = event.data;
      if (
        !data ||
        typeof data !== "object" ||
        !("type" in data) ||
        data.type !== "louez:demo:control"
      )
        return;
      setParentOrigin(event.origin);
      window.parent.postMessage({ type: "louez:demo:ack" }, event.origin);
      if ("visible" in data && typeof data.visible === "boolean") setParentVisible(data.visible);
      if ("scrollPage" in data && typeof data.scrollPage === "boolean")
        setScrollPage(data.scrollPage);
      if ("hovered" in data && typeof data.hovered === "boolean") {
        setHovered(data.hovered);
        if (!data.hovered) setKeyboard(false);
      }
      if ("paused" in data && typeof data.paused === "boolean") {
        setPaused(data.paused);
        setKeyboard(false);
      }
      if (
        "step" in data &&
        typeof data.step === "number" &&
        Number.isInteger(data.step) &&
        data.step >= 0 &&
        data.step <= 2 &&
        scene === "rental"
      ) {
        setStep(data.step);
        setCycle((value) => value + 1);
      }
      if ("reset" in data && data.reset === true) reset();
    };
    window.addEventListener("message", receive);
    // A ready handshake also handles a frame that finished loading off screen.
    if (!standalone && document.referrer) {
      const origin = new URL(document.referrer).origin;
      if (allowed.includes(origin)) {
        setParentOrigin(origin);
        window.parent.postMessage({ type: "louez:demo:ready" }, origin);
      }
    }
    const visibility = () => setPageVisible(document.visibilityState === "visible");
    const leave = () => {
      setHovered(false);
      setKeyboard(false);
    };
    const enter = (event: PointerEvent) => {
      if (event.isTrusted && event.pointerType === "mouse") setHovered(true);
    };
    const key = (event: KeyboardEvent) => {
      if (event.isTrusted) setKeyboard(true);
      if (event.key !== "Escape" || event.defaultPrevented || standalone) return;
      // Let an app popover or cart consume Escape before closing the parent preview.
      if (
        document.querySelector(
          '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [data-slot="popover-popup"]',
        )
      )
        return;
      if (document.referrer) {
        const origin = new URL(document.referrer).origin;
        if (allowed.includes(origin))
          window.parent.postMessage({ type: "louez:demo:close" }, origin);
      }
    };
    const blur = () => setKeyboard(false);
    const touch = (event: PointerEvent) => {
      if (event.isTrusted && event.pointerType !== "mouse") setPaused(true);
    };
    visibility();
    document.addEventListener("visibilitychange", visibility);
    document.addEventListener("pointerdown", touch, true);
    document.documentElement.addEventListener("pointerenter", enter);
    document.documentElement.addEventListener("pointerleave", leave);
    window.addEventListener("keydown", key);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("message", receive);
      document.removeEventListener("visibilitychange", visibility);
      document.removeEventListener("pointerdown", touch, true);
      document.documentElement.removeEventListener("pointerenter", enter);
      document.documentElement.removeEventListener("pointerleave", leave);
      window.removeEventListener("keydown", key);
      window.removeEventListener("blur", blur);
    };
  }, [
    publicEnv.NEXT_PUBLIC_APP_DOMAIN,
    publicEnv.NEXT_PUBLIC_LOUEZ_DEMO_PARENT_ORIGINS,
    scene,
    reset,
  ]);

  useEffect(() => {
    document.documentElement.dataset.demoRunning = String(running);
    // Elapsed time and duration let the landing draw a progress bar that stays in sync with the clock.
    if (parentOrigin)
      window.parent.postMessage(
        {
          type: "louez:demo:state",
          step,
          running,
          ready: sceneReady,
          paused,
          reduced,
          phase,
          elapsed: Math.round(readElapsed()),
          duration: getDemoDuration(currentScene),
        },
        parentOrigin,
      );
  }, [
    step,
    running,
    sceneReady,
    paused,
    parentOrigin,
    reduced,
    phase,
    cycle,
    currentScene,
    readElapsed,
  ]);

  return (
    <NuqsAdapter>
      <StoreProvider
        storeId="demo-store"
        storeSlug="demo"
        storeName="Maison du Vélo"
        currency="EUR"
        timezone="Europe/Paris"
        basePath=""
        periodRules={DEMO_RULES}
        // The visitor watches the shop's owner: every management control is available.
        role="owner"
      >
        <QueryClientProvider client={queryClient}>
          <TooltipProvider>
            <div
              className={cn(
                "demo-canvas min-h-dvh bg-background text-foreground",
                currentScene === "advisor" ? "p-5 sm:p-8" : "p-0",
              )}
              data-demo-poster={poster}
              data-demo-scroll={scrollPage ? "page" : "internal"}
              data-demo-ready={sceneReady}
              data-demo-step={step}
              data-demo-running={running}
              data-demo-visible={parentVisible && pageVisible}
              data-demo-hovered={hovered}
              data-demo-keyboard={keyboard}
              data-demo-phase={phase}
              data-demo-compact={compact}
            >
              <Suspense fallback={<div className="min-h-dvh bg-background" aria-busy="true" />}>
                <DemoSceneReady scene={currentScene} onReady={setReadyScene}>
                  <div key={`${currentScene}-${cycle}`}>
                    {currentScene === "storefront" && (
                      <StorefrontScene
                        compact={compact}
                        period={period}
                        onBookingChange={(nextBooking) => {
                          setBooking(nextBooking);
                          setPeriod(nextBooking.period);
                          setReservationIndex(0);
                          setDetail(null);
                        }}
                      />
                    )}
                    {currentScene === "planning" && (
                      <PlanningScene
                        initialView={planningView}
                        period={period}
                        booking={booking}
                        onOpenReservation={(index, selectedBooking, selectedPeriod, status) => {
                          setReservationIndex(index);
                          setDetail({ booking: selectedBooking, period: selectedPeriod, status });
                          setStep(2);
                          setCycle((value) => value + 1);
                        }}
                      />
                    )}
                    {currentScene === "reservation" && (
                      <ReservationScene
                        period={detail?.period ?? period}
                        reservationIndex={reservationIndex}
                        booking={detail?.booking ?? booking}
                        status={detail?.status ?? "confirmed"}
                        onNavigate={(page) => {
                          setPlanningView(page === "dashboard" ? "dashboard" : "list");
                          setStep(featureScene ? 0 : 1);
                          setCycle((value) => value + 1);
                        }}
                      />
                    )}
                    {isFeatureDemoScene(currentScene) && (
                      <FeatureScene
                        scene={currentScene}
                        period={period}
                        booking={booking}
                        onOpenReservation={(index, selectedBooking, selectedPeriod, status) => {
                          setReservationIndex(index);
                          setDetail({ booking: selectedBooking, period: selectedPeriod, status });
                          setStep(2);
                          setCycle((value) => value + 1);
                        }}
                      />
                    )}
                    {currentScene === "advisor" && <AdvisorScene visible={parentVisible} />}
                  </div>
                </DemoSceneReady>
              </Suspense>
              {!embedded && !poster && (
                <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                  {scene === "rental" &&
                    text.steps.map((label, index) => (
                      <Button
                        key={label}
                        size="sm"
                        variant={step === index ? "default" : "ghost"}
                        onClick={() => {
                          setStep(index);
                          setCycle((value) => value + 1);
                        }}
                      >
                        {label}
                      </Button>
                    ))}
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={paused ? text.play : text.pause}
                    onClick={() => {
                      setPaused((value) => !value);
                      setKeyboard(false);
                    }}
                  >
                    {paused ? <Play /> : <Pause />}
                  </Button>
                  <Button variant="ghost" size="icon" aria-label={text.restart} onClick={reset}>
                    <RotateCcw />
                  </Button>
                </div>
              )}
            </div>
            <div
              ref={cursorRef}
              className="demo-cursor"
              aria-hidden="true"
              data-visible={running && phase > 0}
            >
              <svg width="28" height="32" viewBox="0 0 28 32" fill="none">
                <path
                  d="M3 2L24 18L14 19L10 28L3 2Z"
                  fill="#111"
                  stroke="white"
                  strokeWidth="2"
                  strokeLinejoin="round"
                />
              </svg>
              <span>{actor === "customer" ? text.customer : text.owner}</span>
            </div>
          </TooltipProvider>
        </QueryClientProvider>
      </StoreProvider>
    </NuqsAdapter>
  );
};
