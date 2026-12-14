"use client";

import { DisabledControlsProvider } from "@louez/ui";

import { type ReactNode, useId, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { Globe, Pencil } from "lucide-react";
import { toastManager } from "@louez/ui";
import { ExternalLinkIcon, SuccessSolidIcon, WarningIcon } from "@louez/ui/icons";
import { Button } from "@louez/ui";
import { Input } from "@louez/ui";
import { Switch } from "@louez/ui";
import { Alert, AlertDescription, AlertTitle } from "@louez/ui";
import { Badge } from "@louez/ui";
import { Separator } from "@louez/ui";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@louez/ui";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@louez/ui";
import { PhoneInput } from "@/components/ui/phone-input";
import { FloatingSaveBar } from "@/components/dashboard/floating-save-bar";
import { NotificationTemplateSheet } from "@/components/dashboard/notification-template-sheet";
import { InstallAppCard } from "@/components/dashboard/install-app-card";
import { PushManageCard } from "@/components/dashboard/push-manage-card";
import { SettingsRow, SettingsSection } from "@/components/dashboard/settings-section";
import { useStoreCountry } from "@/contexts/store-context";
import { orpc } from "@/lib/orpc/react";
import { updateDiscordWebhook, updateOwnerPhone, testDiscordWebhook } from "./actions";
import {
  DEFAULT_NOTIFICATION_SETTINGS,
  NOTIFICATION_EVENTS_WITH_OWNER_EMAIL,
  type NotificationSettings,
  type NotificationEventType,
  type CustomerNotificationSettings,
  type CustomerNotificationEventType,
  type CustomerNotificationTemplate,
  type AdminReminderMode,
  type CustomerTemplateNotificationEventType,
  customerNotificationOffersSms,
  customerNotificationOffersTemplate,
} from "@louez/types";
import type { EmailLocale } from "@/lib/email/i18n";
import { cn } from "@louez/utils";

// Hours of the day offered for the daily digest send time.
const DIGEST_HOURS = Array.from({ length: 24 }, (_, i) => i);
const formatHour = (hour: number) => `${String(hour).padStart(2, "0")}:00`;

interface NotificationsFormProps {
  /** Keep edits local and skip device integrations. */
  readOnly?: boolean;
  renderSmsPreview?: (message: string) => ReactNode;
  settings: NotificationSettings;
  discordWebhookUrl: string | null;
  ownerPhone: string | null;
  /** lib/plan-limits.ts SmsQuotaStatus, with `limit` its planLimit. */
  smsQuota: {
    planUsed: number;
    limit: number | null;
    prepaidBalance: number;
    allowed: boolean;
    remaining: number;
    totalAvailable: number;
  };
  customerSettings: CustomerNotificationSettings;
  storeLocale: EmailLocale;
  storeLanguageName: string;
  storeInfo: {
    name: string;
    logoUrl?: string | null;
    email?: string | null;
    phone?: string | null;
    address?: string | null;
    theme?: {
      primaryColor?: string;
    } | null;
  };
}

interface NotificationEvent {
  type: NotificationEventType;
  category: "reservation" | "reminder" | "payment";
}

interface CustomerNotificationEvent {
  type: CustomerNotificationEventType;
  category: "reservation" | "reminder";
}

const NOTIFICATION_EVENTS: NotificationEvent[] = [
  { type: "reservation_new", category: "reservation" },
  { type: "reservation_confirmed", category: "reservation" },
  { type: "reservation_rejected", category: "reservation" },
  { type: "reservation_cancelled", category: "reservation" },
  { type: "reservation_picked_up", category: "reservation" },
  { type: "reservation_completed", category: "reservation" },
  { type: "reservation_reminder_pickup", category: "reminder" },
  { type: "reservation_reminder_return", category: "reminder" },
  { type: "payment_received", category: "payment" },
  { type: "payment_failed", category: "payment" },
  { type: "payment_disputed", category: "payment" },
];

const CUSTOMER_NOTIFICATION_EVENTS: CustomerNotificationEvent[] = [
  { type: "customer_request_received", category: "reservation" },
  { type: "customer_request_accepted", category: "reservation" },
  { type: "customer_request_rejected", category: "reservation" },
  { type: "customer_reservation_confirmed", category: "reservation" },
  { type: "customer_reservation_cancelled", category: "reservation" },
  { type: "customer_partial_return", category: "reservation" },
  { type: "customer_reminder_pickup", category: "reminder" },
  { type: "customer_reminder_return", category: "reminder" },
];

export const NotificationsForm = ({
  settings: initialSettings,
  discordWebhookUrl: initialWebhookUrl,
  ownerPhone: initialOwnerPhone,
  smsQuota,
  customerSettings: initialCustomerSettings,
  storeLocale,
  storeLanguageName,
  storeInfo,
  readOnly = false,
  renderSmsPreview,
}: NotificationsFormProps) => {
  const t = useTranslations("dashboard.settings.notifications");
  const fieldId = useId();
  const storeCountry = useStoreCountry();
  const queryClient = useQueryClient();

  const updateSinglePreferenceMutation = useMutation(
    orpc.dashboard.notifications.updateSinglePreference.mutationOptions(),
  );
  const updateCustomerPreferenceMutation = useMutation(
    orpc.dashboard.notifications.updateCustomerPreference.mutationOptions(),
  );
  const updateCustomerTemplateMutation = useMutation(
    orpc.dashboard.notifications.updateCustomerTemplate.mutationOptions(),
  );
  const updateReminderSettingsMutation = useMutation(
    orpc.dashboard.notifications.updateReminderSettings.mutationOptions(),
  );
  const updateAdminReminderSettingsMutation = useMutation(
    orpc.dashboard.notifications.updateAdminReminderSettings.mutationOptions(),
  );
  const updateDiscordWebhookMutation = useMutation({
    mutationFn: updateDiscordWebhook,
  });
  const testDiscordWebhookMutation = useMutation({
    mutationFn: async () => testDiscordWebhook(),
  });
  const updateOwnerPhoneMutation = useMutation({
    mutationFn: updateOwnerPhone,
  });

  // Admin notification state
  const [settings, setSettings] = useState(initialSettings);
  const [discordWebhookUrl, setDiscordWebhookUrl] = useState(initialWebhookUrl || "");
  const [ownerPhone, setOwnerPhone] = useState(initialOwnerPhone || "");
  const [isDiscordConnected, setIsDiscordConnected] = useState(!!initialWebhookUrl);
  const [isSmsConfigured, setIsSmsConfigured] = useState(!!initialOwnerPhone);
  // What the store holds: the phone and Discord fields save through the
  // floating bar, like every other settings form.
  const [savedOwnerPhone, setSavedOwnerPhone] = useState(initialOwnerPhone || "");
  const [savedWebhookUrl, setSavedWebhookUrl] = useState(initialWebhookUrl || "");
  const isPhoneDirty = ownerPhone !== savedOwnerPhone;
  const isWebhookDirty = discordWebhookUrl !== savedWebhookUrl;

  // Customer notification state
  const [customerSettings, setCustomerSettings] = useState(initialCustomerSettings);
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [editingEventType, setEditingEventType] =
    useState<CustomerTemplateNotificationEventType | null>(null);
  const [editingTemplate, setEditingTemplate] = useState<CustomerNotificationTemplate | null>(null);

  // Reminder timing state
  const [pickupReminderHours, setPickupReminderHours] = useState(
    initialCustomerSettings.reminderSettings?.pickupReminderHours ?? 24,
  );
  const [returnReminderHours, setReturnReminderHours] = useState(
    initialCustomerSettings.reminderSettings?.returnReminderHours ?? 24,
  );

  // Admin reminder timing state (independent of customer timing)
  const [adminPickupReminderHours, setAdminPickupReminderHours] = useState(
    initialSettings.reminderSettings?.pickupReminderHours ?? 24,
  );
  const [adminReturnReminderHours, setAdminReturnReminderHours] = useState(
    initialSettings.reminderSettings?.returnReminderHours ?? 24,
  );
  const [adminReminderMode, setAdminReminderMode] = useState<AdminReminderMode>(
    initialSettings.reminderSettings?.mode ?? "per_reservation",
  );
  const [adminDigestHour, setAdminDigestHour] = useState(
    initialSettings.reminderSettings?.digestHour ?? 8,
  );
  const smsLimitReached = !smsQuota.allowed;
  // Most of the plan's SMS spent, and no prepaid credit behind them.
  const smsLow =
    smsQuota.limit !== null &&
    smsQuota.prepaidBalance === 0 &&
    smsQuota.planUsed >= smsQuota.limit * 0.8;
  const isTogglePending =
    updateSinglePreferenceMutation.isPending || updateCustomerPreferenceMutation.isPending;
  // Why a channel's switches are greyed out: written under its column heading.
  const smsReason = !isSmsConfigured
    ? t("phone.required")
    : smsLimitReached
      ? t("sms.limitReached")
      : undefined;
  const discordReason = !isDiscordConnected ? t("discord.required") : undefined;
  const customerSmsReason = smsLimitReached ? t("sms.limitReached") : undefined;
  const adminChannelNotes = [undefined, smsReason, discordReason, undefined];
  const customerChannelNotes = [undefined, customerSmsReason];

  // Admin toggle handler
  const handleToggle = async (
    eventType: NotificationEventType,
    channel: AdminChannel,
    enabled: boolean,
  ) => {
    setSettings((prev) => ({
      ...prev,
      [eventType]: {
        ...prev[eventType],
        [channel]: enabled,
      },
    }));

    if (readOnly) return;

    try {
      await updateSinglePreferenceMutation.mutateAsync({ eventType, channel, enabled });
      // A switch saves on its own: say so, as the reminder selects do.
      toastManager.add({ title: t("saved"), type: "success" });
    } catch {
      setSettings((prev) => ({
        ...prev,
        [eventType]: {
          ...prev[eventType],
          [channel]: !enabled,
        },
      }));
      toastManager.add({ title: t("saveError"), type: "error" });
    }
  };

  // Customer toggle handler
  const handleCustomerToggle = async (
    eventType: CustomerNotificationEventType,
    channel: "email" | "sms",
    enabled: boolean,
  ) => {
    setCustomerSettings((prev) => ({
      ...prev,
      [eventType]: {
        ...prev[eventType],
        [channel]: enabled,
      },
    }));

    if (readOnly) return;

    try {
      await updateCustomerPreferenceMutation.mutateAsync({ eventType, channel, enabled });
      toastManager.add({ title: t("saved"), type: "success" });
    } catch {
      setCustomerSettings((prev) => ({
        ...prev,
        [eventType]: {
          ...prev[eventType],
          [channel]: !enabled,
        },
      }));
      toastManager.add({ title: t("saveError"), type: "error" });
    }
  };

  const handleSaveWebhook = async () => {
    if (readOnly) {
      setIsDiscordConnected(!!discordWebhookUrl);
      return;
    }
    try {
      const result = await updateDiscordWebhookMutation.mutateAsync(discordWebhookUrl || null);
      if (result.error) {
        toastManager.add({ title: t("discord.invalidUrl"), type: "error" });
        return;
      }
      setIsDiscordConnected(!!discordWebhookUrl);
      setSavedWebhookUrl(discordWebhookUrl);
      toastManager.add({ title: t("discord.saved"), type: "success" });
    } catch {
      toastManager.add({ title: t("discord.invalidUrl"), type: "error" });
    }
  };

  const handleTestDiscord = async () => {
    if (readOnly) return;
    try {
      const result = await testDiscordWebhookMutation.mutateAsync();
      if (result.error) {
        toastManager.add({ title: t("discord.testError"), type: "error" });
        return;
      }
      toastManager.add({ title: t("discord.testSuccess"), type: "success" });
    } catch {
      toastManager.add({ title: t("discord.testError"), type: "error" });
    }
  };

  const handleSavePhone = async () => {
    if (readOnly) {
      setIsSmsConfigured(!!ownerPhone);
      return;
    }
    try {
      const result = await updateOwnerPhoneMutation.mutateAsync(ownerPhone || null);
      if (result.error) {
        toastManager.add({ title: t("phone.invalidNumber"), type: "error" });
        return;
      }
      const hasPhone = !!result.phone;
      setIsSmsConfigured(hasPhone);
      if (result.phone) {
        setOwnerPhone(result.phone);
      }
      setSavedOwnerPhone(result.phone ?? "");
      toastManager.add({ title: t("phone.saved"), type: "success" });
    } catch {
      toastManager.add({ title: t("phone.invalidNumber"), type: "error" });
    }
  };

  // The floating bar saves what changed, each field with its own message.
  const handleSaveContacts = async () => {
    await Promise.all([
      isPhoneDirty ? handleSavePhone() : null,
      isWebhookDirty ? handleSaveWebhook() : null,
    ]);
  };

  const handleResetContacts = () => {
    setOwnerPhone(savedOwnerPhone);
    setDiscordWebhookUrl(savedWebhookUrl);
  };

  const handleOpenTemplateModal = async (eventType: CustomerTemplateNotificationEventType) => {
    setEditingEventType(eventType);
    if (readOnly) {
      setEditingTemplate(customerSettings.templates[eventType] ?? null);
      setTemplateModalOpen(true);
      return;
    }
    try {
      const result = await queryClient.fetchQuery(
        orpc.dashboard.notifications.getCustomerTemplate.queryOptions({
          input: { eventType },
        }),
      );
      setEditingTemplate(result.template);
    } catch {
      setEditingTemplate(null);
    } finally {
      setTemplateModalOpen(true);
    }
  };

  // The partial return's receipt is not customizable: its row offers no template.
  const templateEditor = (eventType: CustomerNotificationEventType) =>
    customerNotificationOffersTemplate(eventType)
      ? () => void handleOpenTemplateModal(eventType)
      : undefined;

  const handleSaveTemplate = async (template: CustomerNotificationTemplate) => {
    if (!editingEventType) return;
    if (readOnly) {
      setCustomerSettings((prev) => ({
        ...prev,
        templates: { ...prev.templates, [editingEventType]: template },
      }));
      setTemplateModalOpen(false);
      setEditingEventType(null);
      setEditingTemplate(null);
      return;
    }

    try {
      await updateCustomerTemplateMutation.mutateAsync({
        eventType: editingEventType,
        template,
      });
      setCustomerSettings((prev) => ({
        ...prev,
        templates: {
          ...prev.templates,
          [editingEventType]: template,
        },
      }));
      toastManager.add({ title: t("templateSaved"), type: "success" });
    } catch {
      toastManager.add({ title: t("saveError"), type: "error" });
    } finally {
      setTemplateModalOpen(false);
      setEditingEventType(null);
      setEditingTemplate(null);
    }
  };

  // Handler for reminder timing changes
  const handleReminderTimingChange = async (type: "pickup" | "return", hours: number) => {
    if (type === "pickup") {
      setPickupReminderHours(hours);
    } else {
      setReturnReminderHours(hours);
    }

    if (readOnly) return;

    try {
      await updateReminderSettingsMutation.mutateAsync({
        pickupReminderHours: type === "pickup" ? hours : pickupReminderHours,
        returnReminderHours: type === "return" ? hours : returnReminderHours,
      });
      toastManager.add({ title: t("saved"), type: "success" });
    } catch {
      toastManager.add({ title: t("saveError"), type: "error" });
    }
  };

  // Persist admin reminder settings. Any field not being changed is resolved
  // from current state, so the procedure always gets a complete payload.
  const persistAdminReminderSettings = async (overrides: {
    pickupReminderHours?: number;
    returnReminderHours?: number;
    mode?: AdminReminderMode;
    digestHour?: number;
  }) => {
    if (readOnly) return;

    try {
      await updateAdminReminderSettingsMutation.mutateAsync({
        pickupReminderHours: overrides.pickupReminderHours ?? adminPickupReminderHours,
        returnReminderHours: overrides.returnReminderHours ?? adminReturnReminderHours,
        mode: overrides.mode ?? adminReminderMode,
        digestHour: overrides.digestHour ?? adminDigestHour,
      });
      toastManager.add({ title: t("saved"), type: "success" });
    } catch {
      toastManager.add({ title: t("saveError"), type: "error" });
    }
  };

  const handleAdminReminderTimingChange = (type: "pickup" | "return", hours: number) => {
    if (type === "pickup") {
      setAdminPickupReminderHours(hours);
      void persistAdminReminderSettings({ pickupReminderHours: hours });
    } else {
      setAdminReturnReminderHours(hours);
      void persistAdminReminderSettings({ returnReminderHours: hours });
    }
  };

  const handleAdminModeChange = (mode: AdminReminderMode) => {
    setAdminReminderMode(mode);
    void persistAdminReminderSettings({ mode });
  };

  const handleAdminDigestHourChange = (hour: number) => {
    setAdminDigestHour(hour);
    void persistAdminReminderSettings({ digestHour: hour });
  };

  // A store saved before a channel existed inherits that channel's default.
  const channelConfig = (eventType: NotificationEventType) => ({
    ...DEFAULT_NOTIFICATION_SETTINGS[eventType],
    ...settings[eventType],
  });
  const reservationEvents = NOTIFICATION_EVENTS.filter((e) => e.category === "reservation");
  const adminReminderEvents = NOTIFICATION_EVENTS.filter((e) => e.category === "reminder");
  const paymentEvents = NOTIFICATION_EVENTS.filter((e) => e.category === "payment");
  const customerReservationEvents = CUSTOMER_NOTIFICATION_EVENTS.filter(
    (e) => e.category === "reservation",
  );
  const customerReminderEvents = CUSTOMER_NOTIFICATION_EVENTS.filter(
    (e) => e.category === "reminder",
  );

  return (
    <TooltipProvider>
      <div className="space-y-[calc(var(--space-xxl)*4/3)]">
        {/* ================================================================ */}
        {/* ADMIN NOTIFICATIONS SECTION */}
        {/* ================================================================ */}
        <div className="space-y-xxl">
          <div className="space-y-xs">
            <h3 className="text-body-l font-heavy">{t("adminSection.title")}</h3>
            <p className="text-body-m text-muted-foreground">{t("adminSection.description")}</p>
          </div>

          {/* Push notifications for this device */}
          {!readOnly && (
            <DisabledControlsProvider disabled={false}>
              <div className="space-y-l">
                {/* The app on this device, then its notifications: on iPhone
                    push needs the app installed first. */}
                <InstallAppCard />
                <PushManageCard />
              </div>
            </DisabledControlsProvider>
          )}

          {/* Phone and Discord in one card, a row each: two cards side by side
              left the Discord field a few characters wide in the desktop column. */}
          <SettingsSection>
            <SettingsRow
              layout="stack"
              labelId={`${fieldId}-phone`}
              label={
                <span className="inline-flex flex-wrap items-center gap-m">
                  {t("phone.title")}
                  {isSmsConfigured && (
                    <Badge variant="success" size="sm">
                      <SuccessSolidIcon className="h-3 w-3" />
                      {t("phone.configured")}
                    </Badge>
                  )}
                </span>
              }
              description={t("phone.description")}
              control={
                <PhoneInput
                  aria-labelledby={`${fieldId}-phone`}
                  placeholder={t("phone.placeholder")}
                  value={ownerPhone}
                  onChange={setOwnerPhone}
                  defaultCountry={storeCountry}
                  className="min-w-0"
                />
              }
            >
              {/* SMS credits: one quiet line, an alert only when they run out. */}
              {smsLimitReached ? (
                <Alert variant="error">
                  <WarningIcon className="h-4 w-4" />
                  <AlertTitle>{t("sms.noCreditsLeft")}</AlertTitle>
                  <AlertDescription className="flex flex-col gap-l @md/section:flex-row @md/section:items-center @md/section:justify-between">
                    <span className="min-w-0">{t("sms.noCreditsDescription")}</span>
                    <Button
                      variant="destructive"
                      className="w-full shrink-0 @md/section:w-auto"
                      render={<Link href="/dashboard/sms" prefetch={readOnly ? false : undefined} onClick={readOnly ? (event) => event.preventDefault() : undefined} />}
                    >
                      {t("sms.buyCredits")}
                    </Button>
                  </AlertDescription>
                </Alert>
              ) : (
                <div className="flex flex-wrap items-center gap-x-m gap-y-xs text-body-m">
                  <span className="text-muted-foreground">{t("sms.quotaLabel")}</span>
                  <span className="font-heavy tabular-nums">
                    {smsQuota.remaining} / {smsQuota.totalAvailable}
                  </span>
                  <span className="text-muted-foreground">{t("sms.remaining")}</span>
                  {smsLow && (
                    <span className="text-warning inline-flex items-center gap-s">
                      <WarningIcon className="h-3.5 w-3.5 shrink-0" />
                      {t("sms.lowWarning")}
                    </span>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    className="-my-xs ms-auto"
                    render={<Link href="/dashboard/sms" prefetch={readOnly ? false : undefined} onClick={readOnly ? (event) => event.preventDefault() : undefined} />}
                  >
                    {t("sms.manage")}
                    <ExternalLinkIcon className="h-3.5 w-3.5" aria-hidden />
                  </Button>
                </div>
              )}
            </SettingsRow>

            <SettingsRow
              layout="stack"
              labelId={`${fieldId}-discord`}
              label={
                <span className="inline-flex flex-wrap items-center gap-m">
                  {t("discord.title")}
                  {isDiscordConnected && (
                    <Badge variant="success" size="sm">
                      <SuccessSolidIcon className="h-3 w-3" />
                      {t("discord.connected")}
                    </Badge>
                  )}
                </span>
              }
              description={t("discord.description")}
              control={
                <Input
                  aria-labelledby={`${fieldId}-discord`}
                  type="url"
                  placeholder={t("discord.placeholder")}
                  value={discordWebhookUrl}
                  onChange={(e) => setDiscordWebhookUrl(e.target.value)}
                  className="min-w-0"
                />
              }
            >
              <div className="flex flex-wrap items-center gap-x-xl gap-y-m">
                {isDiscordConnected && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleTestDiscord}
                    isPending={testDiscordWebhookMutation.isPending}
                  >
                    {t("discord.test")}
                  </Button>
                )}
                <a
                  onClick={readOnly ? (event) => event.preventDefault() : undefined}
                  href="https://support.discord.com/hc/en-us/articles/228383668-Intro-to-Webhooks"
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cn(
                    "inline-flex items-center gap-xs",
                    "text-body-m underline-offset-4",
                    "text-muted-foreground",
                    "hover:text-primary-ink hover:underline",
                  )}
                >
                  {t("discord.howTo")}
                  <ExternalLinkIcon className="h-3.5 w-3.5 shrink-0" aria-hidden />
                </a>
              </div>
            </SettingsRow>
          </SettingsSection>

          {/* Event tables fold under their titles, like the Export page: the
              first one open, the others a click away (all open in the
              landing demo, which plays inside them). */}
          {/* Admin Reservation Events */}
          <SettingsSection title={t("events.reservation.title")} collapsible defaultOpen>
            <div className="space-y-xs">
              <ChannelHeader
                label={t("events.event")}
                channels={ADMIN_CHANNEL_HEADERS}
                notes={adminChannelNotes}
              />
              {reservationEvents.map((event) => (
                <NotificationRow
                  key={event.type}
                  eventType={event.type}
                  label={t(`events.reservation.${event.type}.label`)}
                  description={t(`events.reservation.${event.type}.description`)}
                  config={channelConfig(event.type)}
                  showEmail={NOTIFICATION_EVENTS_WITH_OWNER_EMAIL.includes(event.type)}
                  showPush
                  onToggle={handleToggle}
                  smsDisabled={!isSmsConfigured || smsLimitReached}
                  smsTooltip={smsReason}
                  discordDisabled={!isDiscordConnected}
                  discordTooltip={discordReason}
                  isPending={isTogglePending}
                />
              ))}
            </div>
          </SettingsSection>

          {/* Admin Payment Events */}
          <SettingsSection title={t("events.payment.title")} collapsible defaultOpen={readOnly}>
            <div className="space-y-xs">
              <ChannelHeader
                label={t("events.event")}
                channels={ADMIN_CHANNEL_HEADERS}
                notes={adminChannelNotes}
              />
              {paymentEvents.map((event) => (
                <NotificationRow
                  key={event.type}
                  eventType={event.type}
                  label={t(`events.payment.${event.type}.label`)}
                  description={t(`events.payment.${event.type}.description`)}
                  config={channelConfig(event.type)}
                  showEmail={NOTIFICATION_EVENTS_WITH_OWNER_EMAIL.includes(event.type)}
                  showPush
                  onToggle={handleToggle}
                  smsDisabled={!isSmsConfigured || smsLimitReached}
                  smsTooltip={smsReason}
                  discordDisabled={!isDiscordConnected}
                  discordTooltip={discordReason}
                  isPending={isTogglePending}
                />
              ))}
            </div>
          </SettingsSection>

          {/* Admin Reminders */}
          <SettingsSection
            title={t("events.reminder.title")}
            description={t("events.reminder.description")}
            collapsible
            defaultOpen={readOnly}
          >
            {/* Delivery mode: per-reservation reminders vs. a daily digest */}
            <SettingsRow
              label={t("adminReminderMode.label")}
              description={
                adminReminderMode === "daily_digest"
                  ? t("adminReminderMode.daily_digestDescription")
                  : t("adminReminderMode.per_reservationDescription")
              }
              htmlFor={`${fieldId}-admin-mode`}
              control={
                <Select
                  value={adminReminderMode}
                  onValueChange={(value) => {
                    if (value === "per_reservation" || value === "daily_digest")
                      handleAdminModeChange(value);
                  }}
                  disabled={updateAdminReminderSettingsMutation.isPending}
                >
                  <SelectTrigger id={`${fieldId}-admin-mode`} className="w-full">
                    <SelectValue>{t(`adminReminderMode.${adminReminderMode}`)}</SelectValue>
                  </SelectTrigger>
                  <SelectContent alignItemWithTrigger={false}>
                    <SelectItem
                      value="per_reservation"
                      label={t("adminReminderMode.per_reservation")}
                    >
                      {t("adminReminderMode.per_reservation")}
                    </SelectItem>
                    <SelectItem value="daily_digest" label={t("adminReminderMode.daily_digest")}>
                      {t("adminReminderMode.daily_digest")}
                    </SelectItem>
                  </SelectContent>
                </Select>
              }
            />

            {/* Timing: per-reservation lead times, or the daily digest send time */}
            {adminReminderMode === "per_reservation" ? (
              <>
                <SettingsRow
                  label={t("adminReminderTiming.pickupLabel")}
                  description={t("adminReminderTiming.pickupDescription")}
                  htmlFor={`${fieldId}-admin-pickup`}
                  control={
                    <HoursSelect
                      id={`${fieldId}-admin-pickup`}
                      value={adminPickupReminderHours}
                      onChange={(hours) => handleAdminReminderTimingChange("pickup", hours)}
                      disabled={updateAdminReminderSettingsMutation.isPending}
                      format={(count) => t("reminderTiming.hours", { count })}
                    />
                  }
                />
                <SettingsRow
                  label={t("adminReminderTiming.returnLabel")}
                  description={t("adminReminderTiming.returnDescription")}
                  htmlFor={`${fieldId}-admin-return`}
                  control={
                    <HoursSelect
                      id={`${fieldId}-admin-return`}
                      value={adminReturnReminderHours}
                      onChange={(hours) => handleAdminReminderTimingChange("return", hours)}
                      disabled={updateAdminReminderSettingsMutation.isPending}
                      format={(count) => t("reminderTiming.hours", { count })}
                    />
                  }
                />
              </>
            ) : (
              <SettingsRow
                label={t("adminReminderMode.digestTimeLabel")}
                description={t("adminReminderMode.digestTimeDescription")}
                htmlFor={`${fieldId}-admin-digest`}
                control={
                  <Select
                    value={String(adminDigestHour)}
                    onValueChange={(value) => {
                      if (value !== null) handleAdminDigestHourChange(parseInt(value, 10));
                    }}
                    disabled={updateAdminReminderSettingsMutation.isPending}
                  >
                    <SelectTrigger id={`${fieldId}-admin-digest`} className="w-full">
                      <SelectValue>{formatHour(adminDigestHour)}</SelectValue>
                    </SelectTrigger>
                    <SelectContent alignItemWithTrigger={false}>
                      {DIGEST_HOURS.map((h) => (
                        <SelectItem key={h} value={String(h)} label={formatHour(h)}>
                          {formatHour(h)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                }
              />
            )}

              {/* Reminder Channel Configuration */}
              <div className="space-y-xs">
                <ChannelHeader
                  label={t("events.event")}
                  channels={ADMIN_CHANNEL_HEADERS.slice(0, 3)}
                  notes={adminChannelNotes}
                />
                {adminReminderEvents.map((event) => (
                  <NotificationRow
                    key={event.type}
                    eventType={event.type}
                    label={t(`events.reminder.${event.type}.label`)}
                    description={t(`events.reminder.${event.type}.description`)}
                    config={channelConfig(event.type)}
                    onToggle={handleToggle}
                    smsDisabled={!isSmsConfigured || smsLimitReached}
                    smsTooltip={smsReason}
                    discordDisabled={!isDiscordConnected}
                    discordTooltip={discordReason}
                    isPending={isTogglePending}
                  />
                ))}
              </div>
          </SettingsSection>
        </div>

        <Separator />

        {/* ================================================================ */}
        {/* CUSTOMER NOTIFICATIONS SECTION */}
        {/* ================================================================ */}
        <div className="space-y-xxl" data-demo-target="customer-notifications">
          <div className="flex items-start justify-between gap-l">
            <div className="min-w-0 flex-1 space-y-xs">
              <h3 className="text-body-l font-heavy">{t("customerSection.title")}</h3>
              <p className="text-body-m text-muted-foreground">{t("customerSection.description")}</p>
            </div>
            <div className={cn(
              "flex shrink-0 items-center gap-s",
              "px-l py-s corner-s",
              "text-body-s",
              "text-muted-foreground bg-muted",
            )}>
              <Globe className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{storeLanguageName}</span>
            </div>
          </div>

          {/* Customer Reservation Events */}
          <SettingsSection
            title={t("customerEvents.reservationTitle")}
            collapsible
            defaultOpen={readOnly}
          >
            <div className="space-y-xs">
              <ChannelHeader
                label={t("events.event")}
                channels={CUSTOMER_CHANNEL_HEADERS}
                notes={customerChannelNotes}
                trailingSpacer
              />
              {customerReservationEvents.map((event) => {
                // The partial return's receipt goes by e-mail only.
                const offersSms = customerNotificationOffersSms(event.type);
                return (
                  <CustomerNotificationRow
                    key={event.type}
                    eventType={event.type}
                    label={t(`customerEvents.${event.type}.label`)}
                    description={t(`customerEvents.${event.type}.description`)}
                    config={customerSettings[event.type]}
                    onToggle={handleCustomerToggle}
                    onEditTemplate={templateEditor(event.type)}
                    editTemplateLabel={t("customerTemplates.title")}
                    smsDisabled={!offersSms || smsLimitReached}
                    smsTooltip={!offersSms ? t("customerEvents.emailOnly") : customerSmsReason}
                    isPending={isTogglePending}
                  />
                );
              })}
            </div>
          </SettingsSection>

          {/* Customer Reminder Events */}
          <SettingsSection
            title={t("customerEvents.reminderTitle")}
            description={t("customerEvents.reminderDescription")}
            collapsible
            defaultOpen={readOnly}
          >
            <SettingsRow
              label={t("reminderTiming.pickupLabel")}
              description={t("reminderTiming.pickupDescription")}
              htmlFor={`${fieldId}-customer-pickup`}
              control={
                <HoursSelect
                  id={`${fieldId}-customer-pickup`}
                  value={pickupReminderHours}
                  onChange={(hours) => handleReminderTimingChange("pickup", hours)}
                  disabled={updateReminderSettingsMutation.isPending}
                  format={(count) => t("reminderTiming.hours", { count })}
                />
              }
            />
            <SettingsRow
              label={t("reminderTiming.returnLabel")}
              description={t("reminderTiming.returnDescription")}
              htmlFor={`${fieldId}-customer-return`}
              control={
                <HoursSelect
                  id={`${fieldId}-customer-return`}
                  value={returnReminderHours}
                  onChange={(hours) => handleReminderTimingChange("return", hours)}
                  disabled={updateReminderSettingsMutation.isPending}
                  format={(count) => t("reminderTiming.hours", { count })}
                />
              }
            />

              {/* Reminder Channel Configuration */}
              <div className="space-y-xs">
                <ChannelHeader
                  label={t("events.event")}
                  channels={CUSTOMER_CHANNEL_HEADERS}
                  notes={customerChannelNotes}
                  trailingSpacer
                />
                {customerReminderEvents.map((event) => (
                  <CustomerNotificationRow
                    key={event.type}
                    eventType={event.type}
                    label={t(`customerEvents.${event.type}.label`)}
                    description={t(`customerEvents.${event.type}.description`)}
                    config={customerSettings[event.type]}
                    onToggle={handleCustomerToggle}
                    onEditTemplate={templateEditor(event.type)}
                    editTemplateLabel={t("customerTemplates.title")}
                    smsDisabled={smsLimitReached}
                    smsTooltip={customerSmsReason}
                    isPending={isTogglePending}
                  />
                ))}
              </div>
          </SettingsSection>
        </div>

        {/* SMS running low. Once they run out, the one alert is the one by
            the phone field (« Plus de crédits SMS »). */}
        {smsLow && !smsLimitReached && (
          <Alert variant="default">
            <WarningIcon className="h-4 w-4" />
            <AlertDescription className="flex flex-col gap-l sm:flex-row sm:items-center sm:justify-between">
              <span className="min-w-0">
                {t("sms.lowCredits", {
                  current: smsQuota.remaining,
                  limit: smsQuota.limit ?? 0,
                })}
              </span>
              <Button variant="outline" className="w-full shrink-0 sm:w-auto" render={<Link href="/dashboard/sms" prefetch={readOnly ? false : undefined} onClick={readOnly ? (event) => event.preventDefault() : undefined} />}>
                {t("sms.buyMore")}
              </Button>
            </AlertDescription>
          </Alert>
        )}

        {/* Template Sheet */}
        {editingEventType && (
          <NotificationTemplateSheet
            open={templateModalOpen}
            onOpenChange={setTemplateModalOpen}
            eventType={editingEventType}
            template={editingTemplate || undefined}
            onSave={handleSaveTemplate}
            locale={storeLocale}
            store={storeInfo}
            autoFocus={!readOnly}
            modal={!readOnly}
            renderSmsPreview={renderSmsPreview}
          />
        )}

        {/* The landing demo plays the page in place: no bar there. */}
        {!readOnly && (
          <FloatingSaveBar
            isDirty={isPhoneDirty || isWebhookDirty}
            isLoading={updateOwnerPhoneMutation.isPending || updateDiscordWebhookMutation.isPending}
            onReset={handleResetContacts}
            onSubmit={handleSaveContacts}
          />
        )}
      </div>
    </TooltipProvider>
  );
};

// ============================================================================
// Reminder lead time
// ============================================================================

const REMINDER_HOURS = [1, 2, 4, 6, 12, 24, 48, 72];

/** How long before a pickup or a return a reminder goes out. */
const HoursSelect = ({
  id,
  value,
  onChange,
  disabled,
  format,
}: {
  id: string;
  value: number;
  onChange: (hours: number) => void;
  disabled?: boolean;
  format: (count: number) => string;
}) => (
  <Select
    value={value.toString()}
    onValueChange={(next) => {
      if (next !== null) onChange(parseInt(next, 10));
    }}
    disabled={disabled}
  >
    <SelectTrigger id={id} className="w-full">
      <SelectValue>{format(value)}</SelectValue>
    </SelectTrigger>
    <SelectContent alignItemWithTrigger={false}>
      {REMINDER_HOURS.map((hours) => (
        <SelectItem key={hours} value={String(hours)} label={format(hours)}>
          {format(hours)}
        </SelectItem>
      ))}
    </SelectContent>
  </Select>
);

// ============================================================================
// Channel grid (shared by the admin and customer tables)
// ============================================================================

// Channel names are product names, identical in every locale.
const ADMIN_CHANNEL_HEADERS = ["Email", "SMS", "Discord", "Push"];
const CUSTOMER_CHANNEL_HEADERS = ["Email", "SMS"];

/**
 * Column headings, shown from `sm` up; below, each switch carries its own caption.
 * `notes` (same order as `channels`) says under a heading why its switches are
 * greyed out: the disabled switch's tooltip, written out (a tooltip never
 * opens on a phone). It may spill over the gaps on either side so it stays a
 * few lines. Phones have no headings: the notes open the table instead, each
 * after its channel's name. The switch's own label already says it to screen
 * readers, so both stay hidden from them.
 */
const ChannelHeader = ({
  label,
  channels,
  notes,
  trailingSpacer = false,
}: {
  label: string;
  channels: string[];
  notes?: (string | undefined)[];
  trailingSpacer?: boolean;
}) => {
  const phoneNotes = channels.flatMap((channel, index) => {
    const note = notes?.[index];
    return note ? [{ channel, note }] : [];
  });

  return (
    <>
      <div
        aria-hidden="true"
        className={cn(
          "hidden items-start justify-between gap-xl",
          "edge-b-s py-m",
          "text-body-s font-medium",
          "text-muted-foreground",
          "sm:flex",
        )}
      >
        <span>{label}</span>
        <div className="flex shrink-0 items-start gap-xxl">
          {channels.map((channel, index) => (
            <span key={channel} className="flex w-14 flex-col items-center text-center">
              {channel}
              {notes?.[index] && (
                <span className="mt-xs w-20 text-body-s font-regular text-balance">
                  {notes[index]}
                </span>
              )}
            </span>
          ))}
          {trailingSpacer && <span className="w-10" />}
        </div>
      </div>
      {phoneNotes.length > 0 && (
        <div
          aria-hidden="true"
          className="space-y-xxs edge-b-s pb-m text-body-s text-muted-foreground sm:hidden"
        >
          {phoneNotes.map(({ channel, note }) => (
            <p key={channel}>
              <span className="font-medium">{channel}</span> · {note}
            </p>
          ))}
        </div>
      )}
    </>
  );
};

/** One switch cell: a caption above the switch on phones, a fixed column from `sm` up. */
const ChannelCell = ({ channel, children }: { channel: string; children?: ReactNode }) => (
  <div className="flex min-h-11 flex-col items-start justify-start gap-s sm:w-14 sm:items-center sm:justify-center">
    {children && (
      <span aria-hidden="true" className="text-body-s text-muted-foreground sm:hidden">
        {channel}
      </span>
    )}
    {children}
  </div>
);

/** A switch that can't be used yet, with the reason in a tooltip. */
const DisabledSwitch = ({
  checked,
  reason,
  ariaLabel,
}: {
  checked: boolean;
  reason: string;
  ariaLabel: string;
}) => (
  <Tooltip>
    {/* flex: a block wrapper adds a line box and pushed the switch down. */}
    <TooltipTrigger render={<div className="flex" />}>
      <Switch checked={checked} disabled aria-label={`${ariaLabel} (${reason})`} />
    </TooltipTrigger>
    <TooltipContent>
      <p>{reason}</p>
    </TooltipContent>
  </Tooltip>
);

const EventLabel = ({ label, description }: { label: string; description: string }) => (
  <div className="min-w-0 flex-1 space-y-xxs">
    <p className="text-body-m font-medium">{label}</p>
    <p className="text-body-m text-muted-foreground">{description}</p>
  </div>
);

const rowClassName =
  "flex flex-col gap-m edge-b-s py-l last:edge-none sm:flex-row sm:items-center sm:justify-between sm:gap-xl";

// ============================================================================
// Admin Notification Row
// ============================================================================

type AdminChannel = "email" | "sms" | "discord" | "push";

interface NotificationRowProps {
  eventType: NotificationEventType;
  label: string;
  description: string;
  config: { email: boolean; sms: boolean; discord: boolean; push: boolean };
  onToggle: (eventType: NotificationEventType, channel: AdminChannel, enabled: boolean) => void;
  /** False for an event whose email can never reach the owner: its cell stays empty. */
  showEmail?: boolean;
  /** Whether the row has a push column: every event but the reminders. */
  showPush?: boolean;
  smsDisabled?: boolean;
  smsTooltip?: string;
  discordDisabled?: boolean;
  discordTooltip?: string;
  isPending?: boolean;
}

const NotificationRow = ({
  eventType,
  label,
  description,
  config,
  onToggle,
  showEmail = true,
  showPush = false,
  smsDisabled,
  smsTooltip,
  discordDisabled,
  discordTooltip,
  isPending,
}: NotificationRowProps) => {
  return (
    <div className={rowClassName}>
      <EventLabel label={label} description={description} />
      <div
        className={cn(
          "grid shrink-0 gap-x-xl sm:flex sm:items-center sm:gap-xxl",
          showPush ? "grid-cols-4" : "grid-cols-3",
        )}
      >
        <ChannelCell channel="Email">
          {showEmail && (
            <Switch
              aria-label={`${label} · Email`}
              checked={config.email}
              onCheckedChange={(checked) => onToggle(eventType, "email", checked)}
              disabled={isPending}
            />
          )}
        </ChannelCell>
        <ChannelCell channel="SMS">
          {smsDisabled && smsTooltip ? (
            <DisabledSwitch checked={config.sms} reason={smsTooltip} ariaLabel={`${label} · SMS`} />
          ) : (
            <Switch
              aria-label={`${label} · SMS`}
              checked={config.sms}
              onCheckedChange={(checked) => onToggle(eventType, "sms", checked)}
              disabled={isPending || smsDisabled}
            />
          )}
        </ChannelCell>
        <ChannelCell channel="Discord">
          {discordDisabled && discordTooltip ? (
            <DisabledSwitch
              checked={config.discord}
              reason={discordTooltip}
              ariaLabel={`${label} · Discord`}
            />
          ) : (
            <Switch
              aria-label={`${label} · Discord`}
              checked={config.discord}
              onCheckedChange={(checked) => onToggle(eventType, "discord", checked)}
              disabled={isPending || discordDisabled}
            />
          )}
        </ChannelCell>
        {showPush && (
          <ChannelCell channel="Push">
            <Switch
              aria-label={`${label} · Push`}
              checked={config.push}
              onCheckedChange={(checked) => onToggle(eventType, "push", checked)}
              disabled={isPending}
            />
          </ChannelCell>
        )}
      </div>
    </div>
  );
};

// ============================================================================
// Customer Notification Row
// ============================================================================

interface CustomerNotificationRowProps {
  eventType: CustomerNotificationEventType;
  label: string;
  description: string;
  config: { enabled: boolean; email: boolean; sms: boolean };
  onToggle: (
    eventType: CustomerNotificationEventType,
    channel: "email" | "sms",
    enabled: boolean,
  ) => void;
  /** Absent for a message the store cannot customize. */
  onEditTemplate?: () => void;
  editTemplateLabel: string;
  smsDisabled?: boolean;
  smsTooltip?: string;
  isPending?: boolean;
}

const CustomerNotificationRow = ({
  eventType,
  label,
  description,
  config,
  onToggle,
  onEditTemplate,
  editTemplateLabel,
  smsDisabled,
  smsTooltip,
  isPending,
}: CustomerNotificationRowProps) => {
  return (
    <div className={rowClassName}>
      <EventLabel label={label} description={description} />
      <div className="flex shrink-0 items-center gap-xxl">
        <ChannelCell channel="Email">
          <Switch
            data-demo-target={`${eventType}-email`}
            aria-label={`${label} · Email`}
            checked={config.email}
            onCheckedChange={(checked) => onToggle(eventType, "email", checked)}
            disabled={isPending}
          />
        </ChannelCell>
        <ChannelCell channel="SMS">
          {smsDisabled && smsTooltip ? (
            <DisabledSwitch checked={config.sms} reason={smsTooltip} ariaLabel={`${label} · SMS`} />
          ) : (
            <Switch
              data-demo-target={`${eventType}-sms`}
              aria-label={`${label} · SMS`}
              checked={config.sms}
              onCheckedChange={(checked) => onToggle(eventType, "sms", checked)}
              disabled={isPending || smsDisabled}
            />
          )}
        </ChannelCell>
        <div className="ml-auto flex sm:ml-zero sm:w-10 sm:justify-center">
          {onEditTemplate && (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    data-demo-target={`${eventType}-template`}
                    variant="ghost"
                    size="icon"
                    onClick={onEditTemplate}
                    aria-label={`${editTemplateLabel} · ${label}`}
                  />
                }
              >
                <Pencil className="size-4" aria-hidden="true" />
              </TooltipTrigger>
              <TooltipContent>{editTemplateLabel}</TooltipContent>
            </Tooltip>
          )}
        </div>
      </div>
    </div>
  );
};
