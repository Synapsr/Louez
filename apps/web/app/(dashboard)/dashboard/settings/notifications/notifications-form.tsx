"use client";

import { DisabledControlsProvider } from "@louez/ui";

import { type ReactNode, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { Globe, Pencil } from "lucide-react";
import { toastManager } from "@louez/ui";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@louez/ui";
import {
  CalendarCheckIcon,
  ChatIcon,
  ClockIcon,
  ExternalLinkIcon,
  FastPaymentIcon,
  MobileIcon,
  SuccessSolidIcon,
  WarningIcon,
} from "@louez/ui/icons";
import { Button } from "@louez/ui";
import { Input } from "@louez/ui";
import { Switch } from "@louez/ui";
import { Alert, AlertDescription, AlertTitle } from "@louez/ui";
import { Badge } from "@louez/ui";
import { Separator } from "@louez/ui";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@louez/ui";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@louez/ui";
import { PhoneInput } from "@/components/ui/phone-input";
import { NotificationTemplateSheet } from "@/components/dashboard/notification-template-sheet";
import { PushManageCard } from "@/components/dashboard/push-manage-card";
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
  const tc = useTranslations("common");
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
      toastManager.add({ title: t("phone.saved"), type: "success" });
    } catch {
      toastManager.add({ title: t("phone.invalidNumber"), type: "error" });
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

  return (
    <TooltipProvider>
      <div className="space-y-8">
        {/* ================================================================ */}
        {/* ADMIN NOTIFICATIONS SECTION */}
        {/* ================================================================ */}
        <div className="space-y-6">
          <div className="space-y-1">
            <h2 className="text-base font-semibold">{t("adminSection.title")}</h2>
            <p className="text-sm text-muted-foreground">{t("adminSection.description")}</p>
          </div>

          {/* Push notifications for this device */}
          {!readOnly && (
            <DisabledControlsProvider disabled={false}>
              <PushManageCard />
            </DisabledControlsProvider>
          )}

          {/* Phone & Discord Cards - Side by side on large screens */}
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Phone Number Card */}
            <Card className="flex flex-col">
              <CardHeader className="pb-4">
                <div className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <CardTitle className="flex items-center gap-2">
                      <MobileIcon className="shrink-0" />
                      {t("phone.title")}
                    </CardTitle>
                    <CardDescription>{t("phone.description")}</CardDescription>
                  </div>
                  {isSmsConfigured && (
                    <Badge variant="success" size="sm">
                      <SuccessSolidIcon className="h-3 w-3" />
                      {t("phone.configured")}
                    </Badge>
                  )}
                </div>
              </CardHeader>
              <CardContent className="flex-1 flex flex-col">
                <div className="flex gap-2 items-start">
                  <PhoneInput
                    placeholder={t("phone.placeholder")}
                    value={ownerPhone}
                    onChange={setOwnerPhone}
                    defaultCountry={storeCountry}
                    className="flex-1"
                  />
                  <Button onClick={handleSavePhone} isPending={updateOwnerPhoneMutation.isPending}>
                    {tc("save")}
                  </Button>
                </div>

                {/* SMS Quota Section */}
                <div className="mt-4 pt-4 border-t flex-1">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-medium text-muted-foreground">
                      {t("sms.quotaLabel")}
                    </span>
                    <Button
                      variant="ghost"
                      className="h-7 text-xs"
                      render={<Link href="/dashboard/sms" prefetch={readOnly ? false : undefined} onClick={readOnly ? (event) => event.preventDefault() : undefined} />}
                    >
                      {t("sms.manage")}
                      <ExternalLinkIcon className="ml-1 h-3 w-3" />
                    </Button>
                  </div>
                  {smsLimitReached ? (
                    <Alert variant="error">
                      <WarningIcon className="h-4 w-4" />
                      <AlertTitle>{t("sms.noCreditsLeft")}</AlertTitle>
                      <AlertDescription>
                        <p>{t("sms.noCreditsDescription")}</p>
                        <Button
                          variant="destructive"
                          className="w-full"
                          render={<Link href="/dashboard/sms" prefetch={readOnly ? false : undefined} onClick={readOnly ? (event) => event.preventDefault() : undefined} />}
                        >
                          {t("sms.buyCredits")}
                        </Button>
                      </AlertDescription>
                    </Alert>
                  ) : (
                    <div className="rounded-lg border bg-muted/30 p-3">
                      <div className="flex items-baseline gap-1">
                        <span className="text-2xl font-bold">
                          {smsQuota.remaining}
                        </span>
                        <span className="text-sm text-muted-foreground">
                          / {smsQuota.totalAvailable}
                        </span>
                        <span className="text-xs text-muted-foreground ml-1">
                          {t("sms.remaining")}
                        </span>
                      </div>
                      {smsLow && (
                        <p className="mt-1 text-xs text-warning flex items-center gap-1">
                          <WarningIcon className="h-3 w-3" />
                          {t("sms.lowWarning")}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>

            {/* Discord Card */}
            <Card className="flex flex-col">
              <CardHeader className="pb-4">
                <div className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <CardTitle className="flex items-center gap-2">
                      <ChatIcon className="shrink-0" />
                      {t("discord.title")}
                    </CardTitle>
                    <CardDescription>{t("discord.description")}</CardDescription>
                  </div>
                  {isDiscordConnected && (
                    <Badge variant="success" size="sm">
                      <SuccessSolidIcon className="h-3 w-3" />
                      {t("discord.connected")}
                    </Badge>
                  )}
                </div>
              </CardHeader>
              <CardContent className="flex-1">
                <div className="space-y-3">
                  <div className="flex gap-2">
                    <Input
                      type="url"
                      placeholder={t("discord.placeholder")}
                      value={discordWebhookUrl}
                      onChange={(e) => setDiscordWebhookUrl(e.target.value)}
                      className="flex-1 text-sm"
                    />
                    <Button
                      onClick={handleSaveWebhook}
                      isPending={updateDiscordWebhookMutation.isPending}
                    >
                      {tc("save")}
                    </Button>
                  </div>
                  {isDiscordConnected && (
                    <Button
                      variant="outline"
                      onClick={handleTestDiscord}
                      isPending={testDiscordWebhookMutation.isPending}
                      className="w-full"
                    >
                      {t("discord.test")}
                    </Button>
                  )}
                  <a
                    onClick={readOnly ? (event) => event.preventDefault() : undefined}
                    href="https://support.discord.com/hc/en-us/articles/228383668-Intro-to-Webhooks"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-muted-foreground hover:text-primary flex items-center gap-1"
                  >
                    {t("discord.howTo")}
                    <ExternalLinkIcon className="h-3 w-3" />
                  </a>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Admin Reservation Events */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2">
                <CalendarCheckIcon className="shrink-0" />
                {t("events.reservation.title")}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-1">
                <div className="flex items-center justify-between py-2 text-xs text-muted-foreground border-b">
                  <span>{t("events.event")}</span>
                  <div className="flex items-center gap-6">
                    <span className="w-10 text-center">Email</span>
                    <span className="w-10 text-center">SMS</span>
                    <span className="w-10 text-center">Discord</span>
                    <span className="w-10 text-center">Push</span>
                  </div>
                </div>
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
                    smsTooltip={
                      !isSmsConfigured
                        ? t("phone.required")
                        : smsLimitReached
                          ? t("sms.limitReached")
                          : undefined
                    }
                    discordDisabled={!isDiscordConnected}
                    discordTooltip={!isDiscordConnected ? t("discord.required") : undefined}
                    isPending={isTogglePending}
                  />
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Admin Payment Events */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2">
                <FastPaymentIcon className="shrink-0" />
                {t("events.payment.title")}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-1">
                <div className="flex items-center justify-between py-2 text-xs text-muted-foreground border-b">
                  <span>{t("events.event")}</span>
                  <div className="flex items-center gap-6">
                    <span className="w-10 text-center">Email</span>
                    <span className="w-10 text-center">SMS</span>
                    <span className="w-10 text-center">Discord</span>
                    <span className="w-10 text-center">Push</span>
                  </div>
                </div>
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
                    smsTooltip={
                      !isSmsConfigured
                        ? t("phone.required")
                        : smsLimitReached
                          ? t("sms.limitReached")
                          : undefined
                    }
                    discordDisabled={!isDiscordConnected}
                    discordTooltip={!isDiscordConnected ? t("discord.required") : undefined}
                    isPending={isTogglePending}
                  />
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Admin Reminders */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2">
                <ClockIcon className="shrink-0" />
                {t("events.reminder.title")}
              </CardTitle>
              <CardDescription>{t("events.reminder.description")}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              {/* Delivery mode: per-reservation reminders vs. a daily digest */}
              <div className="space-y-2 sm:max-w-sm">
                <label className="text-sm font-medium">{t("adminReminderMode.label")}</label>
                <Select
                  value={adminReminderMode}
                  onValueChange={(value) => {
                    if (value === "per_reservation" || value === "daily_digest")
                      handleAdminModeChange(value);
                  }}
                  disabled={updateAdminReminderSettingsMutation.isPending}
                >
                  <SelectTrigger className="w-full">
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
                <p className="text-xs text-muted-foreground">
                  {adminReminderMode === "daily_digest"
                    ? t("adminReminderMode.daily_digestDescription")
                    : t("adminReminderMode.per_reservationDescription")}
                </p>
              </div>

              {/* Timing: per-reservation lead times, or the daily digest send time */}
              {adminReminderMode === "per_reservation" ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <label className="text-sm font-medium">
                      {t("adminReminderTiming.pickupLabel")}
                    </label>
                    <Select
                      value={adminPickupReminderHours.toString()}
                      onValueChange={(value) => {
                        if (value !== null)
                          handleAdminReminderTimingChange("pickup", parseInt(value, 10));
                      }}
                      disabled={updateAdminReminderSettingsMutation.isPending}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue>
                          {t("reminderTiming.hours", { count: adminPickupReminderHours })}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent alignItemWithTrigger={false}>
                        <SelectItem value="1" label={t("reminderTiming.hours", { count: 1 })}>
                          {t("reminderTiming.hours", { count: 1 })}
                        </SelectItem>
                        <SelectItem value="2" label={t("reminderTiming.hours", { count: 2 })}>
                          {t("reminderTiming.hours", { count: 2 })}
                        </SelectItem>
                        <SelectItem value="4" label={t("reminderTiming.hours", { count: 4 })}>
                          {t("reminderTiming.hours", { count: 4 })}
                        </SelectItem>
                        <SelectItem value="6" label={t("reminderTiming.hours", { count: 6 })}>
                          {t("reminderTiming.hours", { count: 6 })}
                        </SelectItem>
                        <SelectItem value="12" label={t("reminderTiming.hours", { count: 12 })}>
                          {t("reminderTiming.hours", { count: 12 })}
                        </SelectItem>
                        <SelectItem value="24" label={t("reminderTiming.hours", { count: 24 })}>
                          {t("reminderTiming.hours", { count: 24 })}
                        </SelectItem>
                        <SelectItem value="48" label={t("reminderTiming.hours", { count: 48 })}>
                          {t("reminderTiming.hours", { count: 48 })}
                        </SelectItem>
                        <SelectItem value="72" label={t("reminderTiming.hours", { count: 72 })}>
                          {t("reminderTiming.hours", { count: 72 })}
                        </SelectItem>
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">
                      {t("adminReminderTiming.pickupDescription")}
                    </p>
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-medium">
                      {t("adminReminderTiming.returnLabel")}
                    </label>
                    <Select
                      value={adminReturnReminderHours.toString()}
                      onValueChange={(value) => {
                        if (value !== null)
                          handleAdminReminderTimingChange("return", parseInt(value, 10));
                      }}
                      disabled={updateAdminReminderSettingsMutation.isPending}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue>
                          {t("reminderTiming.hours", { count: adminReturnReminderHours })}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent alignItemWithTrigger={false}>
                        <SelectItem value="1" label={t("reminderTiming.hours", { count: 1 })}>
                          {t("reminderTiming.hours", { count: 1 })}
                        </SelectItem>
                        <SelectItem value="2" label={t("reminderTiming.hours", { count: 2 })}>
                          {t("reminderTiming.hours", { count: 2 })}
                        </SelectItem>
                        <SelectItem value="4" label={t("reminderTiming.hours", { count: 4 })}>
                          {t("reminderTiming.hours", { count: 4 })}
                        </SelectItem>
                        <SelectItem value="6" label={t("reminderTiming.hours", { count: 6 })}>
                          {t("reminderTiming.hours", { count: 6 })}
                        </SelectItem>
                        <SelectItem value="12" label={t("reminderTiming.hours", { count: 12 })}>
                          {t("reminderTiming.hours", { count: 12 })}
                        </SelectItem>
                        <SelectItem value="24" label={t("reminderTiming.hours", { count: 24 })}>
                          {t("reminderTiming.hours", { count: 24 })}
                        </SelectItem>
                        <SelectItem value="48" label={t("reminderTiming.hours", { count: 48 })}>
                          {t("reminderTiming.hours", { count: 48 })}
                        </SelectItem>
                        <SelectItem value="72" label={t("reminderTiming.hours", { count: 72 })}>
                          {t("reminderTiming.hours", { count: 72 })}
                        </SelectItem>
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">
                      {t("adminReminderTiming.returnDescription")}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-2 sm:max-w-sm">
                  <label className="text-sm font-medium">
                    {t("adminReminderMode.digestTimeLabel")}
                  </label>
                  <Select
                    value={String(adminDigestHour)}
                    onValueChange={(value) => {
                      if (value !== null) handleAdminDigestHourChange(parseInt(value, 10));
                    }}
                    disabled={updateAdminReminderSettingsMutation.isPending}
                  >
                    <SelectTrigger className="w-full">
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
                  <p className="text-xs text-muted-foreground">
                    {t("adminReminderMode.digestTimeDescription")}
                  </p>
                </div>
              )}

              <Separator />

              {/* Reminder Channel Configuration */}
              <div className="space-y-1">
                <div className="flex items-center justify-between py-2 text-xs text-muted-foreground border-b">
                  <span>{t("events.event")}</span>
                  <div className="flex items-center gap-6">
                    <span className="w-10 text-center">Email</span>
                    <span className="w-10 text-center">SMS</span>
                    <span className="w-10 text-center">Discord</span>
                  </div>
                </div>
                {adminReminderEvents.map((event) => (
                  <NotificationRow
                    key={event.type}
                    eventType={event.type}
                    label={t(`events.reminder.${event.type}.label`)}
                    description={t(`events.reminder.${event.type}.description`)}
                    config={channelConfig(event.type)}
                    onToggle={handleToggle}
                    smsDisabled={!isSmsConfigured || smsLimitReached}
                    smsTooltip={
                      !isSmsConfigured
                        ? t("phone.required")
                        : smsLimitReached
                          ? t("sms.limitReached")
                          : undefined
                    }
                    discordDisabled={!isDiscordConnected}
                    discordTooltip={!isDiscordConnected ? t("discord.required") : undefined}
                    isPending={isTogglePending}
                  />
                ))}
              </div>
            </CardContent>
          </Card>
        </div>

        <Separator />

        {/* ================================================================ */}
        {/* CUSTOMER NOTIFICATIONS SECTION */}
        {/* ================================================================ */}
        <div className="space-y-6" data-demo-target="customer-notifications">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-1">
              <h2 className="text-base font-semibold">{t("customerSection.title")}</h2>
              <p className="text-sm text-muted-foreground">{t("customerSection.description")}</p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground bg-muted px-2.5 py-1.5 rounded-md">
              <Globe className="h-3.5 w-3.5" />
              <span>{storeLanguageName}</span>
            </div>
          </div>

          {/* Customer Reservation Events */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2">
                <CalendarCheckIcon className="shrink-0" />
                {t("customerEvents.reservationTitle")}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-1">
                <div className="flex items-center justify-between py-2 text-xs text-muted-foreground border-b">
                  <span>{t("events.event")}</span>
                  <div className="flex items-center gap-4">
                    <span className="w-10 text-center">Email</span>
                    <span className="w-10 text-center">SMS</span>
                    <span className="w-8"></span>
                  </div>
                </div>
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
                      smsDisabled={!offersSms || smsLimitReached}
                      smsTooltip={
                        !offersSms
                          ? t("customerEvents.emailOnly")
                          : smsLimitReached
                            ? t("sms.limitReached")
                            : undefined
                      }
                      isPending={isTogglePending}
                    />
                  );
                })}
              </div>
            </CardContent>
          </Card>

          {/* Customer Reminder Events */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2">
                <ClockIcon className="shrink-0" />
                {t("customerEvents.reminderTitle")}
              </CardTitle>
              <CardDescription>{t("customerEvents.reminderDescription")}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              {/* Reminder Timing Configuration */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <label className="text-sm font-medium">{t("reminderTiming.pickupLabel")}</label>
                  <Select
                    value={pickupReminderHours.toString()}
                    onValueChange={(value) => {
                      if (value !== null) handleReminderTimingChange("pickup", parseInt(value, 10));
                    }}
                    disabled={updateReminderSettingsMutation.isPending}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue>
                        {t("reminderTiming.hours", { count: pickupReminderHours })}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent alignItemWithTrigger={false}>
                      <SelectItem value="1" label={t("reminderTiming.hours", { count: 1 })}>
                        {t("reminderTiming.hours", { count: 1 })}
                      </SelectItem>
                      <SelectItem value="2" label={t("reminderTiming.hours", { count: 2 })}>
                        {t("reminderTiming.hours", { count: 2 })}
                      </SelectItem>
                      <SelectItem value="4" label={t("reminderTiming.hours", { count: 4 })}>
                        {t("reminderTiming.hours", { count: 4 })}
                      </SelectItem>
                      <SelectItem value="6" label={t("reminderTiming.hours", { count: 6 })}>
                        {t("reminderTiming.hours", { count: 6 })}
                      </SelectItem>
                      <SelectItem value="12" label={t("reminderTiming.hours", { count: 12 })}>
                        {t("reminderTiming.hours", { count: 12 })}
                      </SelectItem>
                      <SelectItem value="24" label={t("reminderTiming.hours", { count: 24 })}>
                        {t("reminderTiming.hours", { count: 24 })}
                      </SelectItem>
                      <SelectItem value="48" label={t("reminderTiming.hours", { count: 48 })}>
                        {t("reminderTiming.hours", { count: 48 })}
                      </SelectItem>
                      <SelectItem value="72" label={t("reminderTiming.hours", { count: 72 })}>
                        {t("reminderTiming.hours", { count: 72 })}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    {t("reminderTiming.pickupDescription")}
                  </p>
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium">{t("reminderTiming.returnLabel")}</label>
                  <Select
                    value={returnReminderHours.toString()}
                    onValueChange={(value) => {
                      if (value !== null) handleReminderTimingChange("return", parseInt(value, 10));
                    }}
                    disabled={updateReminderSettingsMutation.isPending}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue>
                        {t("reminderTiming.hours", { count: returnReminderHours })}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent alignItemWithTrigger={false}>
                      <SelectItem value="1" label={t("reminderTiming.hours", { count: 1 })}>
                        {t("reminderTiming.hours", { count: 1 })}
                      </SelectItem>
                      <SelectItem value="2" label={t("reminderTiming.hours", { count: 2 })}>
                        {t("reminderTiming.hours", { count: 2 })}
                      </SelectItem>
                      <SelectItem value="4" label={t("reminderTiming.hours", { count: 4 })}>
                        {t("reminderTiming.hours", { count: 4 })}
                      </SelectItem>
                      <SelectItem value="6" label={t("reminderTiming.hours", { count: 6 })}>
                        {t("reminderTiming.hours", { count: 6 })}
                      </SelectItem>
                      <SelectItem value="12" label={t("reminderTiming.hours", { count: 12 })}>
                        {t("reminderTiming.hours", { count: 12 })}
                      </SelectItem>
                      <SelectItem value="24" label={t("reminderTiming.hours", { count: 24 })}>
                        {t("reminderTiming.hours", { count: 24 })}
                      </SelectItem>
                      <SelectItem value="48" label={t("reminderTiming.hours", { count: 48 })}>
                        {t("reminderTiming.hours", { count: 48 })}
                      </SelectItem>
                      <SelectItem value="72" label={t("reminderTiming.hours", { count: 72 })}>
                        {t("reminderTiming.hours", { count: 72 })}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    {t("reminderTiming.returnDescription")}
                  </p>
                </div>
              </div>

              <Separator />

              {/* Reminder Channel Configuration */}
              <div className="space-y-1">
                <div className="flex items-center justify-between py-2 text-xs text-muted-foreground border-b">
                  <span>{t("events.event")}</span>
                  <div className="flex items-center gap-4">
                    <span className="w-10 text-center">Email</span>
                    <span className="w-10 text-center">SMS</span>
                    <span className="w-8"></span>
                  </div>
                </div>
                {customerReminderEvents.map((event) => (
                  <CustomerNotificationRow
                    key={event.type}
                    eventType={event.type}
                    label={t(`customerEvents.${event.type}.label`)}
                    description={t(`customerEvents.${event.type}.description`)}
                    config={customerSettings[event.type]}
                    onToggle={handleCustomerToggle}
                    onEditTemplate={templateEditor(event.type)}
                    smsDisabled={smsLimitReached}
                    smsTooltip={smsLimitReached ? t("sms.limitReached") : undefined}
                    isPending={isTogglePending}
                  />
                ))}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* SMS Warning */}
        {(smsLimitReached || smsLow) && (
          <Alert variant={smsLimitReached ? "error" : "default"}>
            <WarningIcon className="h-4 w-4" />
            <AlertDescription className="flex items-center justify-between">
              <span>
                {smsLimitReached
                  ? t("sms.limitReachedMessage")
                  : t("sms.lowCredits", {
                      current: smsQuota.remaining,
                      limit: smsQuota.limit ?? 0,
                    })}
              </span>
              <Button variant="outline" render={<Link href="/dashboard/sms" prefetch={readOnly ? false : undefined} onClick={readOnly ? (event) => event.preventDefault() : undefined} />}>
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
      </div>
    </TooltipProvider>
  );
};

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
    <div className="flex items-center justify-between py-2.5 border-b last:border-0">
      <div className="space-y-0.5 flex-1 min-w-0 pr-4">
        <p className="text-sm font-medium truncate">{label}</p>
        <p className="text-xs text-muted-foreground truncate">{description}</p>
      </div>
      <div className="flex items-center gap-6 flex-shrink-0">
        <div className="w-10 flex justify-center">
          {showEmail && (
            <Switch
              checked={config.email}
              onCheckedChange={(checked) => onToggle(eventType, "email", checked)}
              disabled={isPending}
            />
          )}
        </div>
        <div className="w-10 flex justify-center">
          {smsDisabled && smsTooltip ? (
            <Tooltip>
              <TooltipTrigger render={<div />}>
                <Switch checked={config.sms} disabled />
              </TooltipTrigger>
              <TooltipContent>
                <p>{smsTooltip}</p>
              </TooltipContent>
            </Tooltip>
          ) : (
            <Switch
              checked={config.sms}
              onCheckedChange={(checked) => onToggle(eventType, "sms", checked)}
              disabled={isPending || smsDisabled}
            />
          )}
        </div>
        <div className="w-10 flex justify-center">
          {discordDisabled && discordTooltip ? (
            <Tooltip>
              <TooltipTrigger render={<div />}>
                <Switch checked={config.discord} disabled />
              </TooltipTrigger>
              <TooltipContent>
                <p>{discordTooltip}</p>
              </TooltipContent>
            </Tooltip>
          ) : (
            <Switch
              checked={config.discord}
              onCheckedChange={(checked) => onToggle(eventType, "discord", checked)}
              disabled={isPending || discordDisabled}
            />
          )}
        </div>
        {showPush && (
          <div className="w-10 flex justify-center">
            <Switch
              checked={config.push}
              onCheckedChange={(checked) => onToggle(eventType, "push", checked)}
              disabled={isPending}
            />
          </div>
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
  smsDisabled,
  smsTooltip,
  isPending,
}: CustomerNotificationRowProps) => {
  return (
    <div className="flex items-center justify-between py-2.5 border-b last:border-0">
      <div className="space-y-0.5 flex-1 min-w-0 pr-4">
        <p className="text-sm font-medium truncate">{label}</p>
        <p className="text-xs text-muted-foreground truncate">{description}</p>
      </div>
      <div className="flex items-center gap-4 flex-shrink-0">
        <div className="w-10 flex justify-center">
          <Switch
            data-demo-target={`${eventType}-email`}
            checked={config.email}
            onCheckedChange={(checked) => onToggle(eventType, "email", checked)}
            disabled={isPending}
          />
        </div>
        <div className="w-10 flex justify-center">
          {smsDisabled && smsTooltip ? (
            <Tooltip>
              <TooltipTrigger render={<div />}>
                <Switch checked={config.sms} disabled />
              </TooltipTrigger>
              <TooltipContent>
                <p>{smsTooltip}</p>
              </TooltipContent>
            </Tooltip>
          ) : (
            <Switch
              data-demo-target={`${eventType}-sms`}
              checked={config.sms}
              onCheckedChange={(checked) => onToggle(eventType, "sms", checked)}
              disabled={isPending || smsDisabled}
            />
          )}
        </div>
        <div className="w-8 flex justify-center">
          {onEditTemplate && (
            <Button
              data-demo-target={`${eventType}-template`}
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={onEditTemplate}
              title="Customize template"
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};
