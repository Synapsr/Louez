"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Code2 } from "lucide-react";
import { useTranslations } from "next-intl";

import type { AiVisibilityView } from "@louez/api/contracts/ai-visibility";
import type { VisibilityStepKey, VisibilityView } from "@louez/api/contracts/visibility";
import {
  Badge,
  Button,
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  toastManager,
} from "@louez/ui";
import { PageHeader, PageHeaderContent, PageHeaderTitle } from "@louez/ui/components/page-header";
import { ChatGptIcon, ClaudeIcon } from "@louez/ui/icons";
import { cn } from "@louez/utils";

import { LIST_TABLE_FRAME } from "@/components/dashboard/shared/list-toolbar";
import { reeentRichTags } from "@/components/shared/reeent-rich-tags";
import { ReeentSymbol } from "@/components/shared/reeent-symbol";
import { apiErrorKey } from "@/lib/orpc/errors";
import { visibilityMutations, visibilityQueries } from "@/lib/queries/visibility.queries";

import { GoogleBusinessPanel } from "./google-business-panel";
import { PosterPanel } from "./poster-panel";
import { SharePanel, type ShareableProduct } from "./share-panel";
import { useVisibilityAnalytics } from "./use-visibility-analytics";
import { nextVisibilityStep, visibilityCounts } from "./util.visibility-steps";
import { VisibilityChannelRow } from "./visibility-channel-row";
import { VisibilityResults } from "./visibility-results";
import { VisibilityStepRow } from "./visibility-step-row";

const PLACEMENT = "page";

/** The assistants themselves, two of their marks overlapping, rather than a generic sparkle. */
const AssistantMarks = () => (
  <span aria-hidden className="flex items-center">
    <span className="bg-background flex size-6 items-center justify-center rounded-full edge-s">
      <ChatGptIcon className="text-foreground size-3.5" />
    </span>
    <span className="bg-background -ms-s flex size-6 items-center justify-center rounded-full edge-s">
      <ClaudeIcon className="size-3.5" />
    </span>
  </span>
);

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
 * The "Se faire connaître" page, one column of flat sections (a hairline
 * between two, no card): what it brought over 28 days as a line of figures,
 * then what to do (the three steps as one numbered list with their progress),
 * then the other ways in, the AI assistants among them with their readiness.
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
  const requestedStep = searchParams.get("step");
  const [openStep, setOpenStep] = useState<VisibilityStepKey | null>(
    () => initialView.steps.find((step) => step.key === requestedStep)?.key ?? null,
  );
  // Asked again while already on the page (the share window's « Google Maps »,
  // « Affiche »): the step opens then too, not only on the first load.
  useEffect(() => {
    const step = initialView.steps.find((candidate) => candidate.key === requestedStep);
    if (step) setOpenStep(step.key);
  }, [requestedStep, initialView.steps]);

  const tracked = useRef(false);
  useEffect(() => {
    if (tracked.current) return;
    tracked.current = true;
    analytics.viewed(PLACEMENT, visibilityCounts(initialView.steps));
    if (aiView) {
      analytics.aiViewed("summary", {
        readyCount: aiView.readiness.filter((item) => item.ready).length,
        itemCount: aiView.readiness.length,
        aiVisits: aiView.visits.total,
        aiCrawls: aiView.crawls.total,
      });
    }
  }, [analytics, initialView.steps, aiView]);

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
  const nextKey = nextVisibilityStep(view.steps)?.key ?? null;
  const aiReady = aiView ? aiView.readiness.filter((item) => item.ready).length : 0;
  const aiTotal = aiView?.readiness.length ?? 0;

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

  return (
    <div className="mx-auto max-w-3xl space-y-xxl">
      <PageHeader>
        <PageHeaderContent>
          <PageHeaderTitle>{t("title")}</PageHeaderTitle>
        </PageHeaderContent>
      </PageHeader>

      <VisibilityResults aiView={aiView} visits={view.visits} />

      <section className="min-w-0 space-y-l edge-t-s border-border pt-xxl">
        <div className="flex items-start justify-between gap-m">
          <div className="min-w-0 space-y-xxs">
            <h2 className="text-body-l font-medium">{t("stepsTitle")}</h2>
            <p className="text-muted-foreground text-body-m text-pretty">{t("description")}</p>
          </div>
          <span className="text-muted-foreground shrink-0 text-body-m tabular-nums">
            {t("progress", { done: decidedCount, total: view.steps.length })}
          </span>
        </div>
        <ol className={cn(LIST_TABLE_FRAME, "divide-border/70 divide-y")}>
          {view.steps.map((step, index) => (
            <VisibilityStepRow
              index={index}
              isNext={step.key === nextKey}
              key={step.key}
              onOpen={() => setOpenStep(step.key)}
              step={step}
            />
          ))}
        </ol>
      </section>

      <section className="min-w-0 space-y-l">
        <h2 className="text-body-l font-medium">{t("other.title")}</h2>
        <ul className={cn(LIST_TABLE_FRAME, "divide-border/70 divide-y")}>
          {marketplaceAvailable && (
            <VisibilityChannelRow
              description={t("other.reeent.description")}
              href="/dashboard/settings/marketplace"
              // reeent's r in its white tile, as on the sales-channel page.
              leading={
                <span className="ring-border flex size-8 items-center justify-center corner-m bg-white ring-1">
                  <ReeentSymbol className="size-5" />
                </span>
              }
              // The name is reeent's logo, at the text's size and on its baseline.
              title={t.rich("other.reeent.title", reeentRichTags)}
            />
          )}
          <VisibilityChannelRow
            description={t("other.website.description")}
            href="/dashboard/settings/integrations/widget"
            icon={Code2}
            title={t("other.website.title")}
          />
          {aiView && (
            <VisibilityChannelRow
              description={t("other.ai.description")}
              href="/dashboard/visibility/ai"
              leading={<AssistantMarks />}
              onClick={() => analytics.aiFixOpened("summary", "ai_page")}
              title={t("ai.title")}
              trailing={
                <Badge variant={aiReady === aiTotal ? "success" : "tertiary"}>
                  {t("ai.readyCount", { ready: aiReady, total: aiTotal })}
                </Badge>
              }
            />
          )}
        </ul>
      </section>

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
                    {/* Declining sits apart, on the left: the way out, not a second answer. */}
                    <Button
                      variant="ghost"
                      className="sm:me-auto"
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
