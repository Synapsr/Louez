"use client";

import { type ReactNode, useId, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { Pencil } from "lucide-react";
import { toastManager } from "@louez/ui";
import { WarningIcon } from "@louez/ui/icons";
import { Button } from "@louez/ui";
import { Switch } from "@louez/ui";
import { Alert, AlertDescription, AlertTitle } from "@louez/ui";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@louez/ui";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@louez/ui";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@louez/ui";
import { NotificationTemplateSheet } from "@/components/dashboard/notification-template-sheet";
import { PurchaseEntry } from "@/components/native/purchase-entry";
import { SettingsRow, SettingsSection } from "@/components/dashboard/settings-section";
import { useStoreCountry } from "@/contexts/store-context";
import { usePurchasesAllowed } from "@/hooks/use-purchases-allowed";
import { orpc } from "@/lib/orpc/react";
import { updateDiscordWebhook, updateOwnerPhone, testDiscordWebhook } from "./actions";
import { NotificationChannels } from "./notification-channels";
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
  // Inside the Louez app, no SMS top-up and no word of one (lib/native/purchases.ts).
  const purchasesAllowed = usePurchasesAllowed();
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

  // Admin notification state. The phone and the Discord webhook are edited
  // in their channel's drawer, which saves them on its own.
  const [settings, setSettings] = useState(initialSettings);
  const [ownerPhone, setOwnerPhone] = useState(initialOwnerPhone || "");
  const [discordWebhookUrl, setDiscordWebhookUrl] = useState(initialWebhookUrl || "");
  const isSmsConfigured = ownerPhone !== "";
  const isDiscordConnected = discordWebhookUrl !== "";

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
  // Why a channel can't be used yet: its cells show the saved switch greyed out, this in a tooltip.
  const smsReason = !isSmsConfigured
    ? t("phone.required")
    : smsLimitReached
      ? t("sms.limitReached")
      : undefined;
  const discordReason = !isDiscordConnected ? t("discord.required") : undefined;
  const customerSmsReason = smsLimitReached ? t("sms.limitReached") : undefined;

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

  const handleSaveWebhook = async (url: string) => {
    if (readOnly) {
      setDiscordWebhookUrl(url);
      return true;
    }
    try {
      const result = await updateDiscordWebhookMutation.mutateAsync(url || null);
      if (result.error) {
        toastManager.add({ title: t("discord.invalidUrl"), type: "error" });
        return false;
      }
      setDiscordWebhookUrl(url);
      toastManager.add({ title: t("discord.saved"), type: "success" });
      return true;
    } catch {
      toastManager.add({ title: t("discord.invalidUrl"), type: "error" });
      return false;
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

  const handleSavePhone = async (phone: string) => {
    if (readOnly) {
      setOwnerPhone(phone);
      return true;
    }
    try {
      const result = await updateOwnerPhoneMutation.mutateAsync(phone || null);
      if (result.error) {
        toastManager.add({ title: t("phone.invalidNumber"), type: "error" });
        return false;
      }
      setOwnerPhone(result.phone ?? "");
      toastManager.add({ title: t("phone.saved"), type: "success" });
      return true;
    } catch {
      toastManager.add({ title: t("phone.invalidNumber"), type: "error" });
      return false;
    }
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

  const adminRow = (event: NotificationEvent, group: "reservation" | "payment" | "reminder") => (
    <NotificationRow
      key={event.type}
      eventType={event.type}
      label={t(`events.${group}.${event.type}.label`)}
      description={t(`events.${group}.${event.type}.description`)}
      config={channelConfig(event.type)}
      showEmail={group === "reminder" || NOTIFICATION_EVENTS_WITH_OWNER_EMAIL.includes(event.type)}
      showPush={group !== "reminder"}
      onToggle={handleToggle}
      smsUnavailable={smsReason}
      discordUnavailable={discordReason}
      isPending={isTogglePending}
    />
  );

  const customerRow = (event: CustomerNotificationEvent) => {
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
        smsUnavailable={!offersSms ? t("customerEvents.emailOnly") : customerSmsReason}
        isPending={isTogglePending}
      />
    );
  };

  const smsLink = (
    <Link
      href="/dashboard/sms"
      prefetch={readOnly ? false : undefined}
      onClick={readOnly ? (event) => event.preventDefault() : undefined}
    />
  );

  return (
    <TooltipProvider>
      <div className="space-y-xxl">
        {/* SMS credits concern both tabs: said once, above them. */}
        {smsLimitReached ? (
          <Alert variant="error">
            <WarningIcon className="h-4 w-4" />
            <AlertTitle>{t("sms.noCreditsLeft")}</AlertTitle>
            <AlertDescription className="flex flex-col gap-l sm:flex-row sm:items-center sm:justify-between">
              <span className="min-w-0">
                {purchasesAllowed ? t("sms.noCreditsDescription") : t("sms.limitReachedMessage")}
              </span>
              <PurchaseEntry>
                <Button
                  variant="destructive"
                  className="w-full shrink-0 sm:w-auto"
                  render={smsLink}
                >
                  {t("sms.buyCredits")}
                </Button>
              </PurchaseEntry>
            </AlertDescription>
          </Alert>
        ) : smsLow ? (
          <Alert variant="default">
            <WarningIcon className="h-4 w-4" />
            <AlertDescription className="flex flex-col gap-l sm:flex-row sm:items-center sm:justify-between">
              <span className="min-w-0">
                {t("sms.lowCredits", { current: smsQuota.remaining, limit: smsQuota.limit ?? 0 })}
              </span>
              <PurchaseEntry>
                <Button variant="outline" className="w-full shrink-0 sm:w-auto" render={smsLink}>
                  {t("sms.buyMore")}
                </Button>
              </PurchaseEntry>
            </AlertDescription>
          </Alert>
        ) : null}

        {/* What reaches the team, and what reaches the customers: two tabs
            rather than one long page. The landing demo plays in the second. */}
        <Tabs defaultValue={readOnly ? "customers" : "team"} className="gap-xxl">
          <TabsList variant="underline">
            <TabsTab value="team">{t("tabs.team")}</TabsTab>
            <TabsTab value="customers">{t("tabs.customers")}</TabsTab>
          </TabsList>

          <TabsPanel value="team" keepMounted className="space-y-xxl">
            {/* SMS and Discord follow the page's read-only state (a member without
                « manage settings » sees them, can't change them); only Push, a
                device setting, is exempt, inside the channels (prod). */}
            <NotificationChannels
              readOnly={readOnly}
              smsQuota={smsQuota}
              smsLimitReached={smsLimitReached}
              smsLow={smsLow}
              ownerPhone={ownerPhone}
              onSavePhone={handleSavePhone}
              isSavingPhone={updateOwnerPhoneMutation.isPending}
              discordWebhookUrl={discordWebhookUrl}
              onSaveWebhook={handleSaveWebhook}
              isSavingWebhook={updateDiscordWebhookMutation.isPending}
              onTestDiscord={() => void handleTestDiscord()}
              isTestingDiscord={testDiscordWebhookMutation.isPending}
              storeCountry={storeCountry}
            />

            {/* One table for every event, grouped, instead of three folds. */}
            <SettingsSection title={t("events.title")}>
              <div>
                <ChannelHeader label={t("events.event")} channels={ADMIN_CHANNEL_HEADERS} />
                <EventGroup title={t("events.reservation.title")} />
                {reservationEvents.map((event) => adminRow(event, "reservation"))}
                <EventGroup title={t("events.payment.title")} />
                {paymentEvents.map((event) => adminRow(event, "payment"))}
                <EventGroup title={t("events.reminder.title")} />
                {adminReminderEvents.map((event) => adminRow(event, "reminder"))}
              </div>

              {/* When the reminders go out: one per reservation, or a daily summary. */}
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
            </SettingsSection>
          </TabsPanel>

          <TabsPanel
            value="customers"
            keepMounted
            className="space-y-xxl"
            data-demo-target="customer-notifications"
          >
            <SettingsSection
              title={t("customerSection.title")}
              // The messages follow the store's language, not the customer's: said here.
              description={`${t("customerSection.description")} · ${t("customerSection.language", { language: storeLanguageName })}`}
            >
              <div>
                <ChannelHeader
                  label={t("events.event")}
                  channels={CUSTOMER_CHANNEL_HEADERS}
                  trailingSpacer
                />
                <EventGroup title={t("customerEvents.reservationTitle")} />
                {customerReservationEvents.map(customerRow)}
                <EventGroup title={t("customerEvents.reminderTitle")} />
                {customerReminderEvents.map(customerRow)}
              </div>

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
            </SettingsSection>
          </TabsPanel>
        </Tabs>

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
 * Column headings, shown from `sm` up; below, each switch carries its own
 * caption. Why a channel can't be used is said by its card above and by the
 * tooltip of its cells, so the headings stay one word each.
 */
const ChannelHeader = ({
  label,
  channels,
  trailingSpacer = false,
}: {
  label: string;
  channels: string[];
  trailingSpacer?: boolean;
}) => (
  <div
    aria-hidden="true"
    className="text-muted-foreground hidden items-center justify-between gap-xl edge-b-s pb-m text-body-s font-medium sm:flex"
  >
    <span>{label}</span>
    <div className="flex shrink-0 items-center gap-xxl">
      {channels.map((channel) => (
        <span key={channel} className="w-14 text-center">
          {channel}
        </span>
      ))}
      {trailingSpacer && <span className="w-10" />}
    </div>
  </div>
);

/** A group's name inside the one table: Reservations, Payments, Reminders. */
const EventGroup = ({ title }: { title: string }) => (
  <p className="text-muted-foreground pt-xl pb-xs text-body-s font-heavy">{title}</p>
);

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

/**
 * A channel that can't be used for this event yet: its saved switch, greyed
 * out (so the owner still sees which events keep it on, as in prod), the
 * reason in a tooltip.
 */
const UnavailableChannel = ({
  reason,
  ariaLabel,
  checked,
}: {
  reason: string;
  ariaLabel: string;
  checked: boolean;
}) => (
  <Tooltip>
    <TooltipTrigger
      render={
        <span
          tabIndex={0}
          aria-label={`${ariaLabel} (${reason})`}
          className="flex items-center outline-none focus-visible:ring-2 focus-visible:ring-ring corner-s"
        />
      }
    >
      <Switch aria-hidden tabIndex={-1} checked={checked} disabled />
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
  /** Why SMS can't be used yet; the cell shows its saved switch, greyed out. */
  smsUnavailable?: string;
  /** Why Discord can't be used yet; the cell shows its saved switch, greyed out. */
  discordUnavailable?: string;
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
  smsUnavailable,
  discordUnavailable,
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
          {smsUnavailable ? (
            <UnavailableChannel
              reason={smsUnavailable}
              ariaLabel={`${label} · SMS`}
              checked={config.sms}
            />
          ) : (
            <Switch
              aria-label={`${label} · SMS`}
              checked={config.sms}
              onCheckedChange={(checked) => onToggle(eventType, "sms", checked)}
              disabled={isPending}
            />
          )}
        </ChannelCell>
        <ChannelCell channel="Discord">
          {discordUnavailable ? (
            <UnavailableChannel
              reason={discordUnavailable}
              ariaLabel={`${label} · Discord`}
              checked={config.discord}
            />
          ) : (
            <Switch
              aria-label={`${label} · Discord`}
              checked={config.discord}
              onCheckedChange={(checked) => onToggle(eventType, "discord", checked)}
              disabled={isPending}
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
  /** Why SMS can't be used for this message; the cell shows its saved switch, greyed out. */
  smsUnavailable?: string;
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
  smsUnavailable,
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
          {smsUnavailable ? (
            <UnavailableChannel
              reason={smsUnavailable}
              ariaLabel={`${label} · SMS`}
              checked={config.sms}
            />
          ) : (
            <Switch
              data-demo-target={`${eventType}-sms`}
              aria-label={`${label} · SMS`}
              checked={config.sms}
              onCheckedChange={(checked) => onToggle(eventType, "sms", checked)}
              disabled={isPending}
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
