"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Code2 } from "lucide-react";
import { useTranslations } from "next-intl";

import type { AiVisibilityView } from "@louez/api/contracts/ai-visibility";
import type { VisibilityStepKey, VisibilityView } from "@louez/api/contracts/visibility";
import {
  Button,
  Card,
  CardPanel,
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  toastManager,
} from "@louez/ui";

import { SetupProgressRing } from "@/components/dashboard/setup/setup-progress-ring";
import { DashboardSectionCard } from "@/components/dashboard/shared/dashboard-section-card";
import { ReeentMark } from "@/components/shared/reeent-mark";
import { apiErrorKey } from "@/lib/orpc/errors";
import { visibilityMutations, visibilityQueries } from "@/lib/queries/visibility.queries";

import { AiVisibilityCard } from "./ai-visibility-summary-card";
import { GoogleBusinessPanel } from "./google-business-panel";
import { PosterPanel } from "./poster-panel";
import { SharePanel, type ShareableProduct } from "./share-panel";
import { useVisibilityAnalytics } from "./use-visibility-analytics";
import { visibilityCounts } from "./util.visibility-steps";
import { VisibilityChannelRow } from "./visibility-channel-row";
import { VisibilityStepRow } from "./visibility-step-row";
import { VisibilityVisitsCard } from "./visibility-visits-card";

const PLACEMENT = "page";

interface VisibilityGuideProps {
  storeId: string;
  storeName: string;
  storeSlug: string;
  storeUrl: string;
  products: readonly ShareableProduct[];
  /** Read by the page on the server. */
  initialView: VisibilityView;
  /** « Être trouvé par les IA », its summary; null for a store without it (`canUseAiVisibility`). */
  aiView: AiVisibilityView | null;
  /** The instance publishes to reeent (`MARKETPLACE_URL`). */
  marketplaceAvailable: boolean;
  /** The store's colour and logo, for its poster. */
  accentColor?: string | null;
  logoUrl?: string | null;
}

/**
 * The "Se faire connaître" page, an overview in two columns: what to do (the
 * three steps as one path with their progress, then reeent and the website)
 * beside what it brought (the shares' visits, the AI assistants with their
 * readiness).
 */
export const VisibilityGuide = ({
  storeId,
  storeName,
  storeSlug,
  storeUrl,
  products,
  initialView,
  aiView,
  marketplaceAvailable,
  accentColor,
  logoUrl,
}: VisibilityGuideProps) => {
  const t = useTranslations("dashboard.visibility");
  const tErrors = useTranslations("errors");
  const queryClient = useQueryClient();
  const analytics = useVisibilityAnalytics(storeId);
  const { data: view } = useQuery({ ...visibilityQueries.get(), initialData: initialView });
  // A link can open a step directly (?step=qr_poster, from the share window).
  const searchParams = useSearchParams();
  const [openStep, setOpenStep] = useState<VisibilityStepKey | null>(() => {
    const requested = searchParams.get("step");
    return initialView.steps.find((step) => step.key === requested)?.key ?? null;
  });

  const tracked = useRef(false);
  useEffect(() => {
    if (tracked.current) return;
    tracked.current = true;
    analytics.viewed(PLACEMENT, visibilityCounts(initialView.steps));
  }, [analytics, initialView.steps]);

  const setStep = useMutation({
    ...visibilityMutations.setStep(),
    onSuccess: (step) => {
      analytics.stepCompleted(step.key, step.status);
      queryClient.setQueryData(visibilityQueries.get().queryKey, (current) =>
        current
          ? {
              ...current,
              steps: current.steps.map((candidate) =>
                candidate.key === step.key ? step : candidate,
              ),
            }
          : current,
      );
      void queryClient.invalidateQueries({ queryKey: visibilityQueries.key() });
      setOpenStep(null);
    },
    onError: (error) => {
      const key = apiErrorKey(error);
      toastManager.add({
        title: key && tErrors.has(key) ? tErrors(key) : tErrors("generic"),
        type: "error",
      });
    },
  });

  const current = view.steps.find((step) => step.key === openStep) ?? null;
  const counts = visibilityCounts(view.steps);
  const decidedCount = counts.done + counts.skipped;

  const panelFor = (key: VisibilityStepKey) => {
    switch (key) {
      case "share_contacts":
        return (
          <SharePanel
            storeId={storeId}
            storeName={storeName}
            storeUrl={storeUrl}
            products={products}
            placement={PLACEMENT}
          />
        );
      case "qr_poster":
        return (
          <PosterPanel
            storeId={storeId}
            storeName={storeName}
            storeSlug={storeSlug}
            storeUrl={storeUrl}
            placement={PLACEMENT}
            accentColor={accentColor}
            logoUrl={logoUrl}
          />
        );
      case "google_business":
        return <GoogleBusinessPanel storeId={storeId} storeUrl={storeUrl} placement={PLACEMENT} />;
    }
  };

  /** What to do: the three steps as one path, then the other ways in. */
  const actions = (
    <>
      <Card className="overflow-hidden">
        <div className="flex items-center gap-3 border-b px-4 py-3.5 sm:px-5">
          <SetupProgressRing
            className="size-6"
            progress={(decidedCount / view.steps.length) * 100}
          />
          <p className="min-w-0 flex-1 text-sm font-medium text-pretty">{t("description")}</p>
          <span className="text-muted-foreground text-sm font-medium tabular-nums">
            {decidedCount}/{view.steps.length}
          </span>
        </div>
        <CardPanel className="p-0 py-1.5">
          {view.steps.map((step, index) => (
            <VisibilityStepRow
              index={index}
              isFirst={index === 0}
              isLast={index === view.steps.length - 1}
              key={step.key}
              onOpen={() => setOpenStep(step.key)}
              step={step}
            />
          ))}
        </CardPanel>
      </Card>

      <DashboardSectionCard contentClassName="-mx-2 space-y-1 sm:-mx-3" title={t("other.title")}>
        {marketplaceAvailable && (
          <VisibilityChannelRow
            description={t("other.reeent.description")}
            href="/dashboard/settings/marketplace"
            leading={
              <ReeentMark className="size-10 shrink-0 rounded-[0.7rem] shadow-[0_0_0_1px_rgb(15_23_60/0.06)]" />
            }
            title={t("other.reeent.title")}
          />
        )}
        <VisibilityChannelRow
          description={t("other.website.description")}
          href="/dashboard/settings/integrations/widget"
          icon={Code2}
          title={t("other.website.title")}
        />
      </DashboardSectionCard>
    </>
  );

  /** What it brought: the shares' visits, then the AI assistants with their readiness. */
  const results = (
    <>
      <VisibilityVisitsCard visits={view.visits} />
      {aiView && <AiVisibilityCard storeId={storeId} view={aiView} />}
    </>
  );

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <h1 className="text-2xl font-bold tracking-tight">{t("title")}</h1>

      {/* Two columns, always in the same places: what to do on the left,
          what it brought on the right. */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-start">
        <div className="space-y-6">{actions}</div>
        <div className="space-y-6">{results}</div>
      </div>

      <Dialog open={current !== null} onOpenChange={(open) => !open && setOpenStep(null)}>
        <DialogPopup className="sm:max-w-md">
          {current && (
            <>
              <DialogHeader>
                <DialogTitle>{t(`steps.${current.key}.title`)}</DialogTitle>
                <DialogDescription>{t(`steps.${current.key}.description`)}</DialogDescription>
              </DialogHeader>
              <DialogPanel>{panelFor(current.key)}</DialogPanel>
              <DialogFooter>
                {current.status === "todo" ? (
                  <>
                    <Button
                      variant="ghost"
                      disabled={setStep.isPending}
                      onClick={() => setStep.mutate({ step: current.key, status: "skipped" })}
                    >
                      {t("actions.skip")}
                    </Button>
                    <Button
                      disabled={setStep.isPending}
                      onClick={() => setStep.mutate({ step: current.key, status: "done" })}
                    >
                      <Check />
                      {t("actions.done")}
                    </Button>
                  </>
                ) : (
                  <Button
                    variant="ghost"
                    disabled={setStep.isPending}
                    onClick={() => setStep.mutate({ step: current.key, status: "todo" })}
                  >
                    {t("actions.reopen")}
                  </Button>
                )}
              </DialogFooter>
            </>
          )}
        </DialogPopup>
      </Dialog>
    </div>
  );
};
