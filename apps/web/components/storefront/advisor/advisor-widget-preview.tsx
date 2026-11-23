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

export interface AdvisorWidgetPreviewProps {
  store: AdvisorPreviewStore;
  values: AdvisorPreviewValues;
  className?: string;
}

/**
 * The advisor as the store's customers see it, for the dashboard advisor
 * page: the storefront in the store's colours, the real launcher and the
 * real panel, then what the mode changes at checkout. Built from the live
 * storefront components, updated as the form is typed, no network.
 */
export const AdvisorWidgetPreview = ({ store, values, className }: AdvisorWidgetPreviewProps) => {
  const t = useTranslations("dashboard.settings.aiAdvisor.widgetPreview");
  const [view, setView] = useState<AdvisorPreviewView>("chat");
  // Picking a mode shows what it changes at checkout; the tabs stay free after.
  const [shownMode, setShownMode] = useState(values.mode);
  if (shownMode !== values.mode) {
    setShownMode(values.mode);
    setView("checkout");
  }

  if (!values.enabled) {
    return (
      <div className={cn("flex flex-col gap-3", className)}>
        <AdvisorPreviewFrame
          storeName={store.name}
          logoUrl={store.logoUrl}
          theme={store.theme}
          label={t("hidden")}
        >
          <AdvisorPreviewHome storeName={store.name} />
        </AdvisorPreviewFrame>
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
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
    <div className={cn("flex flex-col gap-3", className)}>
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
            {/* The panel sets the height: it grows with the welcome message. */}
            <div className="relative z-10 mx-3 mt-3 mb-20 @[30rem]/advisor-preview:ml-auto @[30rem]/advisor-preview:w-96">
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
        <p className="text-xs text-muted-foreground">{t("optionalCheckout")}</p>
      ) : null}
    </div>
  );
};
