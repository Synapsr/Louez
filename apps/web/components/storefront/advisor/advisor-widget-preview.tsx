"use client";

import { useState } from "react";

import { EyeOffIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import type { AiAdvisorLauncherStyle, AiAdvisorMode } from "@louez/types";
import { cn } from "@louez/utils";

import type { StoreThemeInput } from "@/lib/theme/util.store-theme";

import { AdvisorLauncherButton } from "./advisor-launcher-button";
import { AdvisorPreviewCheckout } from "./preview/advisor-preview-checkout";
import { AdvisorPreviewFrame } from "./preview/advisor-preview-frame";
import { AdvisorPreviewHome } from "./preview/advisor-preview-home";
import { AdvisorPreviewPanel } from "./preview/advisor-preview-panel";
import {
  AdvisorPreviewViewSwitch,
  type AdvisorPreviewView,
} from "./preview/advisor-preview-view-switch";

/** The advisor settings as the form holds them right now (unsaved included). */
export interface AdvisorPreviewValues {
  enabled: boolean;
  mode: AiAdvisorMode;
  displayName: string;
  welcomeMessage: string;
  launcherStyle: AiAdvisorLauncherStyle;
}

export interface AdvisorPreviewStore {
  name: string;
  logoUrl: string | null;
  theme: StoreThemeInput;
}

/** A view the page asks for when the owner moves into a section (n changes each time). */
export interface AdvisorPreviewFollow {
  view: AdvisorPreviewView;
  n: number;
}

export interface AdvisorWidgetPreviewProps {
  store: AdvisorPreviewStore;
  values: AdvisorPreviewValues;
  /** The section being edited: the mode shows the checkout, the widget the conversation. */
  follow?: AdvisorPreviewFollow;
  className?: string;
}

/**
 * The advisor as the store's customers see it, for the dashboard advisor
 * page: the storefront in the store's colours, the real launcher and the
 * real panel, then what the mode changes at checkout. Built from the live
 * storefront components, updated as the form is typed, no network.
 */
export const AdvisorWidgetPreview = ({
  store,
  values,
  follow,
  className,
}: AdvisorWidgetPreviewProps) => {
  const t = useTranslations("dashboard.settings.aiAdvisor.widgetPreview");
  const [view, setView] = useState<AdvisorPreviewView>("chat");
  // The preview follows what is being edited: picking a mode shows the
  // checkout, editing the widget (name, welcome, launcher) shows the
  // conversation. The tabs stay free in between.
  const widgetKey = JSON.stringify([values.displayName, values.welcomeMessage, values.launcherStyle]);
  const followN = follow?.n ?? 0;
  const [shown, setShown] = useState({ mode: values.mode, widgetKey, followN });
  if (shown.mode !== values.mode || shown.widgetKey !== widgetKey || shown.followN !== followN) {
    setShown({ mode: values.mode, widgetKey, followN });
    setView(
      shown.mode !== values.mode
        ? "checkout"
        : shown.widgetKey !== widgetKey
          ? "chat"
          : (follow?.view ?? view),
    );
  }

  if (!values.enabled) {
    return (
      <div className={cn("flex flex-col gap-l", className)}>
        <AdvisorPreviewFrame
          storeName={store.name}
          logoUrl={store.logoUrl}
          theme={store.theme}
          label={t("hidden")}
        >
          <AdvisorPreviewHome storeName={store.name} />
        </AdvisorPreviewFrame>
        <p className="flex items-center gap-s text-body-s text-muted-foreground">
          <EyeOffIcon aria-hidden className="size-3.5 shrink-0" />
          {t("hidden")}
        </p>
      </div>
    );
  }

  const isCheckout = view === "checkout";
  // Required mode replaces the floating advisor with the inline verification.
  const showsLauncher = !isCheckout || values.mode !== "required";
  const launcher = showsLauncher ? (
    <AdvisorLauncherButton
      launcherStyle={values.launcherStyle}
      expanded
      tabIndex={-1}
      className={cn("absolute right-3 z-10", isCheckout ? "bottom-20" : "bottom-3")}
    />
  ) : null;

  return (
    <div className={cn("flex flex-col gap-l", className)}>
      <AdvisorPreviewViewSwitch
        value={view}
        onChange={setView}
        label={t("views")}
        options={[
          { value: "chat", label: t("chat") },
          { value: "checkout", label: t("checkout") },
        ]}
      />

      <AdvisorPreviewFrame
        storeName={store.name}
        logoUrl={store.logoUrl}
        theme={store.theme}
        checkout={isCheckout}
        label={isCheckout ? t("checkout") : t("chat")}
      >
        {isCheckout ? (
          <AdvisorPreviewCheckout mode={values.mode} />
        ) : (
          <>
            <div className="absolute inset-0 overflow-hidden">
              <AdvisorPreviewHome storeName={store.name} />
            </div>
            {/* The panel sets the height: it grows with the welcome message.
                Below it, room for the launcher. */}
            <div className="relative z-10 [--launcher-clearance:calc(var(--space-xxl)*10/3)] mx-l mt-l mb-(--launcher-clearance) @[30rem]/advisor-preview:ml-auto @[30rem]/advisor-preview:w-96">
              <AdvisorPreviewPanel
                displayName={values.displayName}
                welcomeMessage={values.welcomeMessage}
              />
            </div>
          </>
        )}
        {launcher}
      </AdvisorPreviewFrame>

      {isCheckout && values.mode === "optional" ? (
        <p className="text-body-s text-muted-foreground">{t("optionalCheckout")}</p>
      ) : null}
      {isCheckout && values.mode === "required" ? (
        <p className="text-body-s text-muted-foreground">{t("requiredCheckout")}</p>
      ) : null}
    </div>
  );
};
