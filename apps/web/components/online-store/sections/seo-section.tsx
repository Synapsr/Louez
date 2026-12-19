"use client";

import { useTranslations } from "next-intl";

import { Button, Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@louez/ui";
import { ExternalLinkIcon } from "@louez/ui/icons";
import { ChevronDown } from "lucide-react";

import { withForm } from "@/hooks/form/form";
import { useStorefrontUrl } from "@/hooks/use-storefront-url";

import { LogoUploadField } from "../fields/logo-upload-field";
import { PanelGroup } from "../panel/panel-group";
import { PanelSwitchRow } from "../panel/panel-switch-row";
import { onlineStoreFormOptions, onlineStoreSectionProps } from "../util.online-store-form";
import type { OnlineStoreSectionProps } from "./online-store-section.types";

const SEARCH_CONSOLE_URL = "https://search.google.com/search-console";

/**
 * The share image, Search Console ownership and whether search engines may
 * index the storefront. For Search Console, the owner adds the storefront URL
 * as a property, picks the HTML tag method and pastes the tag or its token
 * here; the storefront then renders the verification meta on every page.
 * Those steps stay folded until asked for. The switch hides the store from
 * search engines and AI assistants, which also keeps it off the marketplace.
 */
export const SeoSection = withForm({
  ...onlineStoreFormOptions,
  props: onlineStoreSectionProps<OnlineStoreSectionProps>(),
  render: ({ form, uploads, savedValues, store }) => {
    const t = useTranslations("dashboard.settings.seoSettings");
    const tOnline = useTranslations("dashboard.onlineStore.seo");
    const { getAbsoluteUrl } = useStorefrontUrl(store.slug);
    const storefrontUrl = getAbsoluteUrl();

    return (
      <>
        <PanelGroup title={tOnline("shareImage.title")}>
          <form.Field name="seo.shareImageUrl">
            {(field) => (
              <LogoUploadField
                id="share-image-upload"
                kind="hero"
                shape="wide"
                label={tOnline("shareImage.label")}
                helper={`${tOnline("shareImage.description")} ${tOnline("shareImage.fallback")} ${tOnline("shareImage.hint")}`}
                value={field.state.value}
                savedValue={savedValues.seo.shareImageUrl}
                uploads={uploads}
                onChange={field.handleChange}
              />
            )}
          </form.Field>
        </PanelGroup>

        <PanelGroup title={t("verification.title")}>
          <p className="text-muted-foreground text-body-m">{t("verification.accessDescription")}</p>
          <form.AppField name="seo.googleSiteVerification">
            {(field) => (
              <>
                <field.Input
                  label={t("verification.label")}
                  description={
                    store.canManageSettings ? t("verification.help") : t("verification.ownerOnly")
                  }
                  disabled={!store.canManageSettings}
                  // The placeholder is an HTML tag, which ICU would read as rich text.
                  placeholder={t.raw("verification.placeholder")}
                  autoComplete="off"
                  spellCheck={false}
                />
                {store.canManageSettings && field.state.value && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => field.handleChange("")}
                  >
                    {t("verification.removeCode")}
                  </Button>
                )}
              </>
            )}
          </form.AppField>

          <p className="text-muted-foreground text-body-m">{t("verification.revokeHelp")}</p>
          <a
            href="https://support.google.com/webmasters/answer/7687615"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-xs text-body-m underline underline-offset-4"
          >
            {t("verification.manageAccess")}
            <ExternalLinkIcon className="size-3.5" />
          </a>

          <Collapsible>
            <CollapsibleTrigger className="group flex items-center gap-xs corner-s text-muted-foreground text-body-m transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              {tOnline("verificationHowTo")}
              <ChevronDown
                aria-hidden
                className="size-4 transition-transform group-data-panel-open:rotate-180"
              />
            </CollapsibleTrigger>
            <CollapsiblePanel>
              <ol className="list-decimal space-y-s pt-l pl-xxl text-muted-foreground text-body-m">
                <li>
                  {t.rich("verification.step1", {
                    link: (chunks) => (
                      <a
                        href={SEARCH_CONSOLE_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-xs font-medium text-foreground underline underline-offset-4"
                      >
                        {chunks}
                        <ExternalLinkIcon className="size-3.5" />
                      </a>
                    ),
                  })}
                </li>
                <li>
                  {t("verification.step2")}{" "}
                  <code className="break-all corner-s bg-muted px-s py-xxs font-data text-body-s">
                    {storefrontUrl}
                  </code>
                </li>
                <li>{t("verification.step3")}</li>
              </ol>
            </CollapsiblePanel>
          </Collapsible>
        </PanelGroup>

        <PanelGroup title={tOnline("searchIndexing.title")}>
          <form.Field name="seo.allowSearchIndexing">
            {(field) => (
              <PanelSwitchRow
                id="seo-hide-from-search-engines"
                label={tOnline("searchIndexing.hideLabel")}
                hint={store.canManageSettings ? undefined : tOnline("searchIndexing.ownerOnly")}
                // The switch reads "hide": on when indexing is not allowed.
                checked={!field.state.value}
                onCheckedChange={(hidden) => field.handleChange(!hidden)}
                disabled={!store.canManageSettings}
              />
            )}
          </form.Field>
          <p className="text-muted-foreground text-body-m">
            {tOnline("searchIndexing.description")}
          </p>
        </PanelGroup>
      </>
    );
  },
});
