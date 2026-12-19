"use client";

import { useId, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useFormatter, useTranslations } from "next-intl";
import { EyeOff, Plus, Trash2 } from "lucide-react";
import {
  Alert,
  AlertDescription,
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogIcon,
  DialogPanel,
  DialogTitle,
  Input,
  Label,
  Separator,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Switch,
  toastManager,
} from "@louez/ui";
import {
  API_KEY_DOMAINS,
  API_KEY_PERMISSION_PRESETS,
  type ApiKeyDomain,
  type ApiKeyPermissionPreset,
} from "@louez/api/contracts/api-keys";
import type { ApiKeyPermissions } from "@louez/db/schema";
import { EyeIcon, KeyIcon, TerminalIcon, WarningIcon } from "@louez/ui/icons";
import { KeyFillIcon } from "@louez/ui/icons/fill";

import { usePublicEnv } from "@/components/shared/public-env-provider";
import { CopyButton } from "@/components/ui/copy-button";
import { DashboardEmptyState } from "@/components/dashboard/shared/dashboard-empty-state";
import { apiErrorKey } from "@/lib/orpc/errors";
import { orpc } from "@/lib/orpc/react";

// ── Types ────────────────────────────────────────────────────────────────

export type ApiKeyItem = {
  id: string;
  name: string;
  keyPrefix: string;
  permissions: ApiKeyPermissions;
  confirmSensitive: boolean;
  lastUsedAt: Date | null;
  expiresAt: Date | null;
  createdAt: Date;
  revokedAt: Date | null;
};

// ── Permission presets ───────────────────────────────────────────────────

const PRESET_KEYS = [
  "full",
  "readOnly",
  "operations",
] as const satisfies readonly ApiKeyPermissionPreset[];
const isPresetKey = (value: unknown): value is ApiKeyPermissionPreset =>
  PRESET_KEYS.some((key) => key === value);

const PERMISSION_LEVELS = ["none", "read", "write"] as const;
type PermissionLevel = (typeof PERMISSION_LEVELS)[number];
const isPermissionLevel = (value: unknown): value is PermissionLevel =>
  PERMISSION_LEVELS.some((level) => level === value);

// Analytics can be read, never written.
const levelsFor = (domain: ApiKeyDomain): readonly PermissionLevel[] =>
  domain === "analytics" ? ["none", "read"] : PERMISSION_LEVELS;

// A key created before a domain existed holds none of it.
const levelOf = (permissions: ApiKeyPermissions, domain: ApiKeyDomain): PermissionLevel =>
  permissions[domain] ?? "none";

const withLevel = (
  permissions: ApiKeyPermissions,
  domain: ApiKeyDomain,
  level: PermissionLevel,
): ApiKeyPermissions => {
  if (domain === "analytics") {
    return level === "write" ? permissions : { ...permissions, analytics: level };
  }
  return { ...permissions, [domain]: level };
};

/** The preset these rights match, or "custom" once a domain was changed by hand. */
const findPreset = (permissions: ApiKeyPermissions): ApiKeyPermissionPreset | "custom" =>
  PRESET_KEYS.find((key) =>
    API_KEY_DOMAINS.every(
      (domain) => API_KEY_PERMISSION_PRESETS[key][domain] === levelOf(permissions, domain),
    ),
  ) ?? "custom";

// ── Component ────────────────────────────────────────────────────────────

export function ApiKeysPageContent({
  keys: suppliedKeys,
  readOnly = false,
}: {
  /** Supplied keys replace the query: the page lists these only. */
  keys?: ApiKeyItem[];
  /** Nothing is created or revoked, and the dialogs leave the focus where it is. */
  readOnly?: boolean;
} = {}) {
  const t = useTranslations("dashboard.settings.api");
  const tCommon = useTranslations("common");
  // The landing demos render this component too: ids stay unique per instance.
  const fieldId = useId();
  const tErrors = useTranslations("errors");
  const format = useFormatter();
  const { NEXT_PUBLIC_APP_URL: appUrl } = usePublicEnv();
  // From the configured app URL, identical on the server and in the browser, unlike window.location.
  const mcpUrl = `${new URL(appUrl).origin}/api/mcp`;
  const queryClient = useQueryClient();

  const [showCreate, setShowCreate] = useState(false);
  const [newKeyName, setNewKeyName] = useState("");
  const [permissions, setPermissions] = useState<ApiKeyPermissions>(
    API_KEY_PERMISSION_PRESETS.full,
  );
  const [createdKey, setCreatedKey] = useState<string | null>(null);
  const [showMcpConfig, setShowMcpConfig] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState<string | null>(null);

  const errorTitle = (error: unknown) => {
    const key = apiErrorKey(error);
    return key && tErrors.has(key) ? tErrors(key) : tErrors("generic");
  };

  const keysQuery = useQuery({
    ...orpc.dashboard.apiKeys.list.queryOptions({ input: {} }),
    enabled: !suppliedKeys,
  });

  const createMutation = useMutation({
    ...orpc.dashboard.apiKeys.create.mutationOptions(),
    onSuccess: (data: { id: string; key: string; prefix: string }) => {
      setCreatedKey(data.key);
      setNewKeyName("");
      setPermissions(API_KEY_PERMISSION_PRESETS.full);
      queryClient.invalidateQueries({
        queryKey: orpc.dashboard.apiKeys.list.queryOptions({ input: {} }).queryKey,
      });
    },
    onError: (error: Error) => {
      toastManager.add({ title: errorTitle(error), type: "error" });
    },
  });

  const revokeMutation = useMutation({
    ...orpc.dashboard.apiKeys.revoke.mutationOptions(),
    onSuccess: () => {
      toastManager.add({ title: t("keyRevoked"), type: "success" });
      setConfirmRevoke(null);
      queryClient.invalidateQueries({
        queryKey: orpc.dashboard.apiKeys.list.queryOptions({ input: {} }).queryKey,
      });
    },
    onError: (error: Error) => {
      toastManager.add({ title: errorTitle(error), type: "error" });
    },
  });

  const confirmationMutation = useMutation({
    ...orpc.dashboard.apiKeys.updateConfirmation.mutationOptions(),
    onSuccess: () => {
      toastManager.add({ title: t("confirmSensitiveSaved"), type: "success" });
      queryClient.invalidateQueries({
        queryKey: orpc.dashboard.apiKeys.list.queryOptions({ input: {} }).queryKey,
      });
    },
    onError: (error: Error) => {
      toastManager.add({ title: errorTitle(error), type: "error" });
    },
  });

  const selectedPreset = findPreset(permissions);

  const mcpConfig = JSON.stringify(
    {
      mcpServers: {
        louez: {
          url: mcpUrl,
          headers: { Authorization: "Bearer <YOUR_API_KEY>" },
        },
      },
    },
    null,
    2,
  );

  const keys = suppliedKeys ?? ((keysQuery.data ?? []) as ApiKeyItem[]);

  return (
    <div className="space-y-[calc(var(--space-xxl)*4/3)]">
      {/* ── API Keys ──────────────────────────────────────────────────── */}
      {/* The connect guide's developer section links here. */}
      <div id="api-keys" className="scroll-mt-8 space-y-xl">
        <div className="flex flex-col gap-l sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 space-y-xs">
            <h3 className="text-body-m font-medium">{t("keysTitle")}</h3>
            <p className="text-muted-foreground text-body-m">{t("keysDescription")}</p>
          </div>
          <Button
            size="sm"
            className="w-full shrink-0 sm:w-auto"
            data-api-key-create
            onClick={() => setShowCreate(true)}
          >
            <Plus className="mr-s h-3.5 w-3.5" aria-hidden="true" />
            {t("createKey")}
          </Button>
        </div>

        {!suppliedKeys && keysQuery.isLoading ? (
          <div className="space-y-m">
            {[1, 2].map((i) => (
              <Skeleton key={i} className="h-16 w-full corner-m" />
            ))}
          </div>
        ) : keys.length === 0 ? (
          <DashboardEmptyState
            icon={KeyIcon}
            description={t("noKeys")}
            className="corner-l edge-s py-[calc(var(--space-xxl)*5/3)]"
          />
        ) : (
          // One frame, the keys split by hairlines: no card per key.
          <ul className="bg-card divide-border/70 divide-y corner-l edge-s">
            {keys.map((apiKey) => {
              const grantedDomains = API_KEY_DOMAINS.filter(
                (d) => levelOf(apiKey.permissions, d) !== "none",
              );
              return (
                <li key={apiKey.id} className="min-w-0 space-y-l p-xl">
                  <div className="flex items-start justify-between gap-l">
                    <div className="flex min-w-0 flex-1 items-start gap-l">
                      <KeyIcon
                        className="text-muted-foreground mt-xxs h-4 w-4 shrink-0"
                        aria-hidden="true"
                      />
                      <div className="min-w-0 space-y-xs">
                        <p className="text-body-m font-medium break-words">{apiKey.name}</p>
                        <p className="text-muted-foreground text-body-s break-all">
                          <span className="font-data">{apiKey.keyPrefix}...</span>
                          {apiKey.lastUsedAt && (
                            <>
                              {" · "}
                              {t("lastUsed")}{" "}
                              {format.dateTime(new Date(apiKey.lastUsedAt), {
                                dateStyle: "medium",
                              })}
                            </>
                          )}
                        </p>
                        {/* What the key may do, in words, on every width. */}
                        {grantedDomains.length > 0 && (
                          <div className="flex flex-wrap gap-xs pt-xs">
                            {grantedDomains.map((d) => (
                              <Badge key={d} variant="secondary">
                                {t(`domains.${d}`)} ·{" "}
                                {t(`levels.${levelOf(apiKey.permissions, d)}`)}
                              </Badge>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-destructive hover:text-destructive shrink-0"
                      aria-label={`${t("revokeConfirm")} – ${apiKey.name}`}
                      disabled={readOnly}
                      onClick={() => setConfirmRevoke(apiKey.id)}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                  <div className="flex items-center justify-between gap-xl sm:ps-[calc(var(--space-xxl)*1.25)]">
                    <Label
                      id={`${fieldId}-confirm-${apiKey.id}-label`}
                      htmlFor={`${fieldId}-confirm-${apiKey.id}`}
                      className="text-muted-foreground min-w-0 text-body-m font-regular"
                    >
                      {t("confirmSensitive")}
                    </Label>
                    <Switch
                      id={`${fieldId}-confirm-${apiKey.id}`}
                      aria-labelledby={`${fieldId}-confirm-${apiKey.id}-label`}
                      className="shrink-0"
                      checked={apiKey.confirmSensitive}
                      disabled={readOnly || confirmationMutation.isPending}
                      onCheckedChange={(checked) =>
                        confirmationMutation.mutate({
                          keyId: apiKey.id,
                          confirmSensitive: checked,
                        })
                      }
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <Separator />

      {/* ── Endpoints ─────────────────────────────────────────────────── */}
      <div className="space-y-xl">
        <div className="space-y-xs">
          <h3 className="text-body-m font-medium">{t("endpointsTitle")}</h3>
          <p className="text-muted-foreground text-body-m">{t("endpointsDescription")}</p>
        </div>

        {/* Both servers in one frame, then the client configuration. */}
        <ul className="bg-card divide-border/70 divide-y corner-l edge-s">
          <li className="min-w-0 space-y-m p-xl">
            <p className="flex items-center gap-m text-body-m font-medium">
              <TerminalIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
              {t("mcpServerTitle")}
            </p>
            <p className="text-muted-foreground text-body-m">{t("mcpDescription")}</p>
            <code className="bg-muted block corner-s px-m py-xs text-body-s break-all">
              {mcpUrl}
            </code>
          </li>
          <li className="min-w-0 space-y-m p-xl">
            <p className="flex items-center gap-m text-body-m font-medium">
              <TerminalIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
              {t("stdioTitle")}
            </p>
            <p className="text-muted-foreground text-body-m">{t("stdioDescription")}</p>
            <code className="bg-muted block corner-s px-m py-xs text-body-s break-all">
              npx tsx packages/mcp/bin/louez-mcp.ts
            </code>
          </li>
          <li className="min-w-0 space-y-l p-xl">
            <Button
              variant="outline"
              size="sm"
              className="w-full sm:w-auto"
              aria-expanded={showMcpConfig}
              aria-controls={`${fieldId}-mcp-config`}
              onClick={() => setShowMcpConfig(!showMcpConfig)}
            >
              {showMcpConfig ? (
                <EyeOff className="mr-s h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <EyeIcon className="mr-s h-3.5 w-3.5" aria-hidden="true" />
              )}
              {t("showMcpConfig")}
            </Button>

            {showMcpConfig && (
              <div id={`${fieldId}-mcp-config`} className="space-y-l">
                <div className="flex flex-col gap-m sm:flex-row sm:items-start sm:justify-between">
                  <p className="text-muted-foreground min-w-0 text-body-m break-words">
                    {t("mcpConfigHint")}
                  </p>
                  <CopyButton
                    value={mcpConfig}
                    label={tCommon("copy")}
                    variant="outline"
                    size="sm"
                    className="shrink-0 self-start"
                  />
                </div>
                {/* Wraps instead of scrolling sideways; the copy button takes the exact text. */}
                <pre className="bg-muted corner-m p-xl text-body-s whitespace-pre-wrap [overflow-wrap:anywhere]">
                  {mcpConfig}
                </pre>
              </div>
            )}
          </li>
        </ul>
      </div>

      {/* ── Create Key Dialog ─────────────────────────────────────────── */}
      <Dialog
        modal={!readOnly}
        open={showCreate}
        onOpenChange={(open) => {
          setShowCreate(open);
          if (!open) {
            setCreatedKey(null);
          }
        }}
      >
        <DialogContent
          className="sm:max-w-md"
          initialFocus={readOnly ? false : undefined}
          finalFocus={readOnly ? false : undefined}
        >
          {createdKey ? (
            <>
              <DialogHeader sky="lagon" layout="hero" heroKey={<KeyFillIcon />}>
                <DialogTitle>{t("keyCreatedTitle")}</DialogTitle>
                <DialogDescription>{t("keyCreatedDescription")}</DialogDescription>
              </DialogHeader>
              <DialogPanel className="space-y-l">
                <div className="bg-muted flex items-center gap-m corner-m p-l">
                  <code className="min-w-0 flex-1 text-body-m break-all">{createdKey}</code>
                  <CopyButton
                    value={createdKey}
                    label={tCommon("copy")}
                    variant="ghost"
                    size="sm"
                    className="shrink-0"
                  />
                </div>
                <Alert variant="error">
                  <WarningIcon className="mt-xxs h-4 w-4 shrink-0" />
                  <AlertDescription>{t("keyCreatedWarning")}</AlertDescription>
                </Alert>
              </DialogPanel>
              <DialogFooter>
                <Button
                  onClick={() => {
                    setShowCreate(false);
                    setCreatedKey(null);
                  }}
                >
                  {t("done")}
                </Button>
              </DialogFooter>
            </>
          ) : (
            <>
              <DialogHeader sky="lagon" layout="hero" heroKey={<KeyFillIcon />}>
                <DialogTitle>{t("createKeyTitle")}</DialogTitle>
                <DialogDescription>{t("createKeyDescription")}</DialogDescription>
              </DialogHeader>
              <DialogPanel className="space-y-xl">
                <div className="space-y-m">
                  <Label htmlFor={`${fieldId}-name`}>{t("keyName")}</Label>
                  <Input
                    id={`${fieldId}-name`}
                    placeholder={t("keyNamePlaceholder")}
                    value={newKeyName}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                      setNewKeyName(e.target.value)
                    }
                    autoFocus={!readOnly}
                  />
                </div>

                <div className="space-y-m">
                  <Label htmlFor={`${fieldId}-preset`}>{t("permissionsPreset")}</Label>
                  <Select
                    value={selectedPreset}
                    onValueChange={(value) => {
                      if (isPresetKey(value)) setPermissions(API_KEY_PERMISSION_PRESETS[value]);
                    }}
                  >
                    <SelectTrigger id={`${fieldId}-preset`} data-api-key-preset>
                      <SelectValue>
                        {t(
                          selectedPreset === "full"
                            ? "presetFull"
                            : selectedPreset === "readOnly"
                              ? "presetReadOnly"
                              : selectedPreset === "operations"
                                ? "presetOperations"
                                : "presetCustom",
                        )}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem
                        value="full"
                        label={t("presetFull")}
                        data-api-key-preset-option="full"
                      >
                        {t("presetFull")}
                      </SelectItem>
                      <SelectItem
                        value="readOnly"
                        label={t("presetReadOnly")}
                        data-api-key-preset-option="readOnly"
                      >
                        {t("presetReadOnly")}
                      </SelectItem>
                      <SelectItem
                        value="operations"
                        label={t("presetOperations")}
                        data-api-key-preset-option="operations"
                      >
                        {t("presetOperations")}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div role="group" aria-labelledby={`${fieldId}-permissions`} className="space-y-m">
                  <p id={`${fieldId}-permissions`} className="text-body-m font-medium">
                    {t("permissionsDetail")}
                  </p>
                  <div className="grid grid-cols-1 gap-s">
                    {API_KEY_DOMAINS.map((domain) => (
                      <div
                        key={domain}
                        className="flex items-center justify-between gap-l corner-s edge-s px-l py-s"
                      >
                        <span className="min-w-0 text-body-m">{t(`domains.${domain}`)}</span>
                        <Select
                          value={levelOf(permissions, domain)}
                          onValueChange={(value) => {
                            if (isPermissionLevel(value)) {
                              setPermissions((current) => withLevel(current, domain, value));
                            }
                          }}
                        >
                          <SelectTrigger
                            size="sm"
                            className="w-40 shrink-0 sm:w-44"
                            aria-label={t(`domains.${domain}`)}
                            data-api-key-domain={domain}
                          >
                            <SelectValue>{t(`levels.${levelOf(permissions, domain)}`)}</SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            {levelsFor(domain).map((level) => (
                              <SelectItem
                                key={level}
                                value={level}
                                label={t(`levels.${level}`)}
                                data-api-key-level={`${domain}:${level}`}
                              >
                                {t(`levels.${level}`)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    ))}
                  </div>
                </div>
              </DialogPanel>
              <DialogFooter>
                <Button data-dismiss variant="ghost" onClick={() => setShowCreate(false)}>
                  {t("cancel")}
                </Button>
                <Button
                  onClick={() =>
                    createMutation.mutate({
                      name: newKeyName,
                      permissions,
                    })
                  }
                  disabled={readOnly || !newKeyName.trim() || createMutation.isPending}
                >
                  {t("create")}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* ── Revoke Confirmation Dialog ────────────────────────────────── */}
      <Dialog open={!!confirmRevoke} onOpenChange={() => setConfirmRevoke(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogIcon tone="destructive">
              <Trash2 />
            </DialogIcon>
            <DialogTitle>{t("revokeTitle")}</DialogTitle>
            <DialogDescription>{t("revokeDescription")}</DialogDescription>
          </DialogHeader>
          <DialogFooter variant="stacked">
            <Button variant="ghost" size="lg" onClick={() => setConfirmRevoke(null)}>
              {t("cancel")}
            </Button>
            <Button
              variant="destructive"
              size="xl"
              onClick={() => {
                if (confirmRevoke) revokeMutation.mutate({ keyId: confirmRevoke });
              }}
              disabled={revokeMutation.isPending}
            >
              {t("revokeConfirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
