"use client";

import { useCallback, useEffect, useMemo } from "react";

import Link from "next/link";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import {
  Badge,
  Button,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  Skeleton,
  toastManager,
} from "@louez/ui";
import { ArrowLeftIcon, ExternalLinkIcon, WarningIcon } from "@louez/ui/icons";

import { DashboardBreadcrumbLabel } from "@/components/dashboard/dashboard-breadcrumbs-context";
import { SettingsRow, SettingsSection } from "@/components/dashboard/settings-section";
import { nativeBackLinkProps } from "@/components/native/util.native-back";
import { getIntegration } from "@/lib/integrations/registry";
import type { IntegrationDetail } from "@/lib/integrations/registry/types";
import { orpc } from "@/lib/orpc/react";

type IntegrationDetailViewProps = {
  integrationId: string;
};

const TULIP_INTEGRATION_ID = "tulip";

/**
 * One integration, configuration first: someone arriving from the catalog
 * wants to set it up, so its panel (or the button that unlocks it) comes
 * right under the name. What it does, how it works and who provides it
 * follow, for those still deciding.
 */
export function IntegrationDetailView({ integrationId }: IntegrationDetailViewProps) {
  const t = useTranslations();
  const queryClient = useQueryClient();

  const prefetchTulipState = useCallback(() => {
    if (integrationId !== TULIP_INTEGRATION_ID) {
      return;
    }

    void queryClient.prefetchQuery(
      orpc.dashboard.integrations.getTulipState.queryOptions({
        input: {},
      }),
    );
  }, [integrationId, queryClient]);

  useEffect(() => {
    prefetchTulipState();
  }, [prefetchTulipState]);

  const resolveMessage = (key: string, fallback: string): string => {
    try {
      const value = t(key as never);
      if (!value || value === key) {
        return fallback;
      }

      return value;
    } catch {
      return fallback;
    }
  };

  const detailQuery = useQuery(
    orpc.dashboard.integrations.getDetail.queryOptions({
      input: { integrationId },
    }),
  );

  const setEnabledMutation = useMutation(
    orpc.dashboard.integrations.setEnabled.mutationOptions({
      onSuccess: async (_, input) => {
        toastManager.add({
          type: "success",
          title: resolveMessage(
            input.enabled
              ? "dashboard.settings.integrationsHub.toasts.enabled"
              : "dashboard.settings.integrationsHub.toasts.disabled",
            input.enabled ? "Integration enabled." : "Integration disabled.",
          ),
        });

        await queryClient.invalidateQueries({
          queryKey: orpc.dashboard.integrations.getDetail.key({
            input: { integrationId },
          }),
        });
        await queryClient.invalidateQueries({
          queryKey: orpc.dashboard.integrations.listCatalog.key({ input: {} }),
        });
        if (integration?.category) {
          await queryClient.invalidateQueries({
            queryKey: orpc.dashboard.integrations.listCategory.key({
              input: { category: integration.category },
            }),
          });
        }
      },
      onError: () => {
        toastManager.add({
          type: "error",
          title: resolveMessage("errors.generic", "Something went wrong."),
        });
      },
    }),
  );

  const integration: IntegrationDetail | null =
    detailQuery.data && !("error" in detailQuery.data)
      ? (detailQuery.data.integration as unknown as IntegrationDetail)
      : null;
  const usesConnectionAsEnabledState =
    integration?.id === "tulip" || integration?.category === "calendar";
  const showConfigurationLockedCard = !usesConnectionAsEnabledState && !integration?.enabled;
  const registration = useMemo(() => getIntegration(integrationId), [integrationId]);
  const ConfigurationPanel = registration?.adapter.getConfigurationPanel?.();
  const breadcrumbLabel = registration
    ? resolveMessage(registration.manifest.nameKey, integrationId)
    : integrationId;

  // Same back link as the other integration pages (widget, MCP, API).
  const backLink = (
    <Link
      href="/dashboard/settings/integrations"
      {...nativeBackLinkProps}
      className="text-muted-foreground hover:text-foreground inline-flex items-center gap-s text-body-m transition"
    >
      <ArrowLeftIcon className="h-4 w-4" aria-hidden="true" />
      {resolveMessage("dashboard.settings.embed.backToIntegrations", "Integrations")}
    </Link>
  );

  // Same width and rhythm as SettingsPageShell, the frame of every settings page.
  const pageClassName = "mx-auto w-full min-w-0 max-w-4xl space-y-xl sm:space-y-xxl";

  if (detailQuery.isLoading) {
    return (
      <>
        <DashboardBreadcrumbLabel label={breadcrumbLabel} />
        <div className={pageClassName}>
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-20 corner-xl" />
          <Skeleton className="h-48 corner-xl" />
        </div>
      </>
    );
  }

  if (detailQuery.isError || !integration) {
    return (
      <>
        <DashboardBreadcrumbLabel label={breadcrumbLabel} />
        <div className={pageClassName}>
          {backLink}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-m">
                <WarningIcon className="h-5 w-5 shrink-0" />
                {resolveMessage(
                  "dashboard.settings.integrationsHub.detailNotFoundTitle",
                  "Integration not found",
                )}
              </CardTitle>
              <CardDescription>
                {resolveMessage(
                  "dashboard.settings.integrationsHub.detailNotFoundDescription",
                  "The integration could not be loaded.",
                )}
              </CardDescription>
            </CardHeader>
          </Card>
        </div>
      </>
    );
  }

  const name = resolveMessage(integration.nameKey, integration.id);

  // The provider's website, unless a resource link already points to it.
  const resourceLinks = [
    ...integration.resourceLinks.map((resource: { labelKey: string; url: string }) => ({
      url: resource.url,
      label: resolveMessage(resource.labelKey, resource.url),
    })),
    ...(integration.resourceLinks.some(
      (resource: { url: string }) => resource.url === integration.websiteUrl,
    )
      ? []
      : [
          {
            url: integration.websiteUrl,
            label: resolveMessage(
              "dashboard.settings.integrationsHub.visitWebsite",
              "Visit website",
            ),
          },
        ]),
  ];

  const enableButton = (
    <Button
      type="button"
      className="w-full sm:w-auto"
      disabled={setEnabledMutation.isPending}
      onClick={() => {
        setEnabledMutation.mutate({
          integrationId,
          enabled: true,
        });
      }}
    >
      {resolveMessage("dashboard.settings.integrationsHub.enableAction", "Enable integration")}
    </Button>
  );

  return (
    <>
      <DashboardBreadcrumbLabel label={breadcrumbLabel} />
      <div className={pageClassName}>
        {backLink}

        {/* The page title, with the provider's logo: no card around it, as on
            every other settings page. */}
        <div className="flex items-start gap-l sm:gap-xl">
          <div className="bg-background size-12 shrink-0 overflow-hidden corner-l edge-s p-s sm:size-14 sm:p-m">
            <img src={integration.logoPath} alt="" className="h-full w-full object-contain" />
          </div>
          <div className="min-w-0 flex-1 space-y-xs">
            <div className="flex flex-wrap items-center gap-x-m gap-y-xs">
              <h2 className="text-body-l font-heavy sm:text-body-xl">{name}</h2>
              {/* The state the merchant acts on sits by the name; "Stable" told them
                  nothing, so only a beta or upcoming stage is flagged. */}
              <Badge variant={integration.enabled ? "success" : "expired"}>
                {integration.enabled
                  ? resolveMessage(
                      "dashboard.settings.integrationsHub.statusLabels.enabled",
                      "Enabled",
                    )
                  : resolveMessage(
                      "dashboard.settings.integrationsHub.statusLabels.disabled",
                      "Disabled",
                    )}
              </Badge>
              {!usesConnectionAsEnabledState && (
                <Badge variant={integration.connected ? "success" : "expired"}>
                  {integration.connected
                    ? resolveMessage(
                        "dashboard.settings.integrationsHub.statusLabels.connected",
                        "Connected",
                      )
                    : resolveMessage(
                        "dashboard.settings.integrationsHub.statusLabels.notConnected",
                        "Not connected",
                      )}
                </Badge>
              )}
              {/* Beta or upcoming: a fact about the integration, not an ended state. */}
              {integration.status !== "stable" && (
                <Badge variant="secondary">
                  {resolveMessage(
                    `dashboard.settings.integrationsHub.lifecycle.${integration.status}`,
                    integration.status,
                  )}
                </Badge>
              )}
            </div>
            <p className="text-muted-foreground text-body-m sm:text-body-l">
              {resolveMessage(
                integration.descriptionKey,
                resolveMessage(
                  "dashboard.settings.integrationsHub.fallbackDescription",
                  "Integration details are available on this page.",
                ),
              )}
            </p>
          </div>
        </div>

        {/* ── Configuration, first ─────────────────────────────────────── */}
        {showConfigurationLockedCard ? (
          <SettingsSection>
            <SettingsRow
              layout="stack"
              label={resolveMessage(
                "dashboard.settings.integrationsHub.configurationLockedTitle",
                "Enable to configure",
              )}
              description={resolveMessage(
                "dashboard.settings.integrationsHub.configurationLockedDescription",
                "You need to enable this integration before opening its configuration.",
              )}
            >
              <div>{enableButton}</div>
            </SettingsRow>
          </SettingsSection>
        ) : ConfigurationPanel ? (
          <ConfigurationPanel />
        ) : (
          <SettingsSection>
            <SettingsRow
              layout="stack"
              label={resolveMessage(
                "dashboard.settings.integrationsHub.configurationUnavailableTitle",
                "Configuration unavailable",
              )}
              description={resolveMessage(
                "dashboard.settings.integrationsHub.configurationUnavailableDescription",
                "This integration does not expose a configuration panel yet.",
              )}
            />
            <SettingsRow
              layout="stack"
              label={resolveMessage(
                "dashboard.settings.integrationsHub.dangerZoneTitle",
                "Danger zone",
              )}
              description={resolveMessage(
                "dashboard.settings.integrationsHub.dangerZoneDescription",
                "Disable this integration to stop synchronization and hide its checkout behavior.",
              )}
            >
              {!usesConnectionAsEnabledState && (
                <div>
                  <Button
                    type="button"
                    variant="destructive"
                    className="w-full sm:w-auto"
                    disabled={setEnabledMutation.isPending}
                    onClick={() => {
                      setEnabledMutation.mutate({
                        integrationId,
                        enabled: false,
                      });
                    }}
                  >
                    {resolveMessage(
                      "dashboard.settings.integrationsHub.disableAction",
                      "Disable integration",
                    )}
                  </Button>
                </div>
              )}
            </SettingsRow>
          </SettingsSection>
        )}

        {/* ── What it does, for those still deciding ───────────────────── */}
        <SettingsSection
          title={resolveMessage("dashboard.settings.integrationsHub.featuresTitle", "What it does")}
        >
          <ul className="text-muted-foreground list-disc space-y-m ps-xxl text-body-m">
            {integration.featureKeys.map((featureKey: string) => (
              <li key={featureKey}>{resolveMessage(featureKey, featureKey)}</li>
            ))}
          </ul>
          {/* The gallery only when the provider gave screenshots: an empty
              "Gallery" title read as a broken page. */}
          {integration.galleryPaths.length > 0 && (
            <div className="space-y-l">
              <p className="text-body-m font-medium">
                {resolveMessage("dashboard.settings.integrationsHub.galleryTitle", "Gallery")}
              </p>
              <div className="grid gap-l @md/section:grid-cols-2">
                {integration.galleryPaths.map((imagePath: string) => (
                  <div key={imagePath} className="bg-background overflow-hidden corner-m edge-s">
                    <img src={imagePath} alt={name} className="h-full w-full object-cover" />
                  </div>
                ))}
              </div>
            </div>
          )}
        </SettingsSection>

        <SettingsSection
          title={resolveMessage("dashboard.settings.integrationsHub.aboutTitle", "About")}
        >
          {integration.aboutSections?.length ? (
            integration.aboutSections.map((section) => (
              <SettingsRow
                key={section.titleKey}
                layout="stack"
                label={resolveMessage(section.titleKey, section.titleKey)}
              >
                <ul className="text-muted-foreground list-disc space-y-s ps-xxl text-body-m">
                  {section.bodyKeys.map((bodyKey) => (
                    <li key={bodyKey}>{resolveMessage(bodyKey, bodyKey)}</li>
                  ))}
                </ul>
              </SettingsRow>
            ))
          ) : (
            <p className="text-muted-foreground text-body-m">
              {resolveMessage(integration.aboutKey, integration.aboutKey)}
            </p>
          )}
        </SettingsSection>

        <SettingsSection
          title={resolveMessage(
            "dashboard.settings.integrationsHub.metadataTitle",
            "Integration details",
          )}
        >
          <SettingsRow
            layout="inline"
            label={resolveMessage(
              "dashboard.settings.integrationsHub.metadata.provider",
              "Provider",
            )}
            control={
              <span className="text-muted-foreground text-body-m">{integration.providerName}</span>
            }
          />
          <SettingsRow
            layout="inline"
            label={resolveMessage(
              "dashboard.settings.integrationsHub.metadata.category",
              "Category",
            )}
            control={
              <span className="text-muted-foreground text-body-m">
                {resolveMessage(
                  `dashboard.settings.integrationsHub.categories.${integration.category}.name`,
                  integration.category,
                )}
              </span>
            }
          />
          <SettingsRow
            layout="auto"
            label={resolveMessage(
              "dashboard.settings.integrationsHub.metadata.resources",
              "Resources",
            )}
            control={
              <ul className="flex flex-col gap-s @md/section:items-end">
                {resourceLinks.map((resource) => (
                  <li key={resource.url}>
                    <a
                      href={resource.url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-primary-ink inline-flex items-center gap-xs text-body-m hover:underline"
                    >
                      <span className="min-w-0 break-words">{resource.label}</span>
                      <ExternalLinkIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    </a>
                  </li>
                ))}
              </ul>
            }
          />
        </SettingsSection>
      </div>
    </>
  );
}
