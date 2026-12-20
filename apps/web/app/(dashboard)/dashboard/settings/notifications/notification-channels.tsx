"use client";

import { type ReactNode, useId, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { BellOff, Download } from "lucide-react";

import {
  Button,
  DisabledControlsProvider,
  Drawer,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerPanel,
  DrawerPopup,
  DrawerTitle,
  Input,
  Label,
  toastManager,
} from "@louez/ui";
import { useIsMobile } from "@louez/ui/hooks/use-mobile";
import { BellIcon, ExternalLinkIcon, WarningIcon } from "@louez/ui/icons";
import { cn } from "@louez/utils";

import { useInstallPromptEntry } from "@/components/dashboard/install-prompt";
import { PurchaseEntry } from "@/components/native/purchase-entry";
import { PhoneInput } from "@/components/ui/phone-input";
import { useNativeApp } from "@/hooks/use-native-app";
import { usePushSubscription } from "@/hooks/use-push-subscription";

/** Whether a channel reaches you yet: a dot and a word, green once it does. */
type ChannelTone = "ready" | "off" | "warning";

interface ChannelCardProps {
  name: string;
  status: ReactNode;
  tone: ChannelTone;
  detail?: ReactNode;
  action?: ReactNode;
}

/**
 * One channel at a glance: its name, whether it reaches you, and the one
 * thing to do about it. Four side by side, two on a narrow column.
 */
const ChannelCard = ({ name, status, tone, detail, action }: ChannelCardProps) => (
  <div className="bg-card flex min-w-0 flex-col gap-xs corner-l p-l shadow-card">
    <p className="text-body-m font-heavy">{name}</p>
    <p
      className={cn(
        "flex min-w-0 items-center gap-s text-body-s font-medium",
        tone === "ready" && "text-success",
        tone === "off" && "text-muted-foreground",
        tone === "warning" && "text-warning",
      )}
    >
      <span aria-hidden className="size-1.5 shrink-0 corner-full bg-current" />
      <span className="truncate">{status}</span>
    </p>
    {detail && <div className="text-muted-foreground min-w-0 text-body-s">{detail}</div>}
    {action && <div className="mt-auto flex flex-wrap items-center gap-s pt-s">{action}</div>}
  </div>
);

interface NotificationChannelsProps {
  readOnly: boolean;
  smsQuota: { remaining: number; totalAvailable: number };
  smsLimitReached: boolean;
  smsLow: boolean;
  /** The saved number, empty when there is none. */
  ownerPhone: string;
  onSavePhone: (phone: string) => Promise<boolean>;
  isSavingPhone: boolean;
  /** The saved webhook, empty when there is none. */
  discordWebhookUrl: string;
  onSaveWebhook: (url: string) => Promise<boolean>;
  isSavingWebhook: boolean;
  onTestDiscord: () => void;
  isTestingDiscord: boolean;
  storeCountry?: string;
}

/**
 * « Vos canaux »: Email, SMS, Discord and Push in a row, each saying whether
 * it reaches you. SMS and Discord are set in a drawer; Push acts on this
 * device right in its card.
 */
export const NotificationChannels = ({
  readOnly,
  smsQuota,
  smsLimitReached,
  smsLow,
  ownerPhone,
  onSavePhone,
  isSavingPhone,
  discordWebhookUrl,
  onSaveWebhook,
  isSavingWebhook,
  onTestDiscord,
  isTestingDiscord,
  storeCountry,
}: NotificationChannelsProps) => {
  const t = useTranslations("dashboard.settings.notifications");
  const [openDrawer, setOpenDrawer] = useState<"sms" | "discord" | null>(null);
  const hasPhone = ownerPhone !== "";
  const hasDiscord = discordWebhookUrl !== "";

  const smsStatus = !hasPhone
    ? { tone: "off" as const, label: t("channels.notSet") }
    : smsLimitReached
      ? { tone: "warning" as const, label: t("sms.noCreditsLeft") }
      : { tone: smsLow ? ("warning" as const) : ("ready" as const), label: ownerPhone };

  return (
    <section className="@container/channels space-y-l">
      <h3 className="text-body-l font-heavy">{t("channels.title")}</h3>
      <div className="grid grid-cols-2 gap-l @xl/channels:grid-cols-4">
        <ChannelCard
          name="Email"
          tone="ready"
          status={t("channels.emailStatus")}
          detail={t("channels.emailDetail")}
        />
        <ChannelCard
          name="SMS"
          tone={smsStatus.tone}
          status={smsStatus.label}
          detail={
            // No quota (billing off, or an unlimited plan): Infinity, said in words.
            Number.isFinite(smsQuota.totalAvailable)
              ? t("channels.smsCredits", {
                  remaining: smsQuota.remaining,
                  total: smsQuota.totalAvailable,
                })
              : t("channels.smsUnlimited")
          }
          action={
            <Button variant="outline" size="sm" onClick={() => setOpenDrawer("sms")}>
              {hasPhone ? t("channels.edit") : t("channels.add")}
            </Button>
          }
        />
        <ChannelCard
          name="Discord"
          tone={hasDiscord ? "ready" : "off"}
          status={hasDiscord ? t("discord.connected") : t("channels.notConnected")}
          action={
            <Button variant="outline" size="sm" onClick={() => setOpenDrawer("discord")}>
              {hasDiscord ? t("channels.edit") : t("channels.connect")}
            </Button>
          }
        />
        {readOnly ? (
          <ChannelCard name="Push" tone="off" status={t("channels.pushOff")} />
        ) : (
          // This device's own setting: open to every member, whatever the page's
          // « manage settings » gate (prod exempted Push alone).
          <DisabledControlsProvider disabled={false}>
            <PushChannelCard />
          </DisabledControlsProvider>
        )}
      </div>

      <SmsDrawer
        open={openDrawer === "sms"}
        onOpenChange={(open) => setOpenDrawer(open ? "sms" : null)}
        ownerPhone={ownerPhone}
        onSave={onSavePhone}
        isSaving={isSavingPhone}
        smsQuota={smsQuota}
        smsLimitReached={smsLimitReached}
        smsLow={smsLow}
        readOnly={readOnly}
        storeCountry={storeCountry}
      />
      <DiscordDrawer
        open={openDrawer === "discord"}
        onOpenChange={(open) => setOpenDrawer(open ? "discord" : null)}
        webhookUrl={discordWebhookUrl}
        onSave={onSaveWebhook}
        isSaving={isSavingWebhook}
        onTest={onTestDiscord}
        isTesting={isTestingDiscord}
        readOnly={readOnly}
      />
    </section>
  );
};

/**
 * Push on this device: switched on from the card itself. Where the browser
 * needs the app first (an iPhone), the card offers to install it.
 */
const PushChannelCard = () => {
  const t = useTranslations("dashboard.settings.notifications");
  const tErrors = useTranslations("errors");
  const tNative = useTranslations("nativeApp.push");
  const { state, busy, enable, disable, openSettings } = usePushSubscription();
  const { isNativeApp } = useNativeApp();
  const install = useInstallPromptEntry({ ignoreSnooze: true });

  const handleEnable = async () => {
    const ok = await enable();
    if (!ok) {
      toastManager.add({ title: tErrors("generic"), type: "error" });
      return;
    }
    toastManager.add({ title: t("push.confirmTitle"), type: "success" });
    // The app has no service worker: its notifications come from the phone.
    if (isNativeApp) return;
    // A real notification doubles as proof the pipeline works end to end.
    try {
      const registration = await navigator.serviceWorker.ready;
      await registration.showNotification(t("push.confirmTitle"), {
        body: t("push.confirmBody"),
        icon: "/icons/icon-192.png",
        badge: "/icons/icon-192.png",
      });
    } catch {
      /* showNotification can be unavailable: the toast already confirmed */
    }
  };

  const handleDisable = async () => {
    try {
      await disable();
    } catch {
      // Turned off on this phone; the server is told again later.
      toastManager.add({ title: tErrors("generic"), type: "error" });
      return;
    }
    toastManager.add({ title: t("push.disabledToast") });
  };

  const installButton = install.visible ? (
    <Button variant="ghost" size="sm" onClick={install.open}>
      <Download />
      {install.action}
    </Button>
  ) : null;

  const card =
    state === "subscribed" ? (
      <ChannelCard
        name="Push"
        tone="ready"
        status={t("channels.pushOn")}
        action={
          <Button variant="outline" size="sm" onClick={handleDisable} isPending={busy}>
            <BellOff />
            {t("push.disable")}
          </Button>
        }
      />
    ) : state === "prompt" ? (
      <ChannelCard
        name="Push"
        tone="off"
        status={t("channels.pushOff")}
        action={
          <>
            <Button size="sm" onClick={handleEnable} isPending={busy}>
              <BellIcon />
              {t("channels.enable")}
            </Button>
            {installButton}
          </>
        }
      />
    ) : state === "ios-needs-install" ? (
      <ChannelCard
        name="Push"
        tone="off"
        status={t("channels.pushNeedsApp")}
        action={installButton}
      />
    ) : state === "denied" && openSettings ? (
      // Refused in the app: the phone's settings, one tap away.
      <ChannelCard
        name="Push"
        tone="warning"
        status={tNative("blocked")}
        detail={tNative("deniedDetail")}
        action={
          <Button variant="outline" size="sm" onClick={() => void openSettings()}>
            {tNative("openSettings")}
          </Button>
        }
      />
    ) : state === "denied" ? (
      // Blocked in the browser: how to unblock it (prod's help), on the card.
      <ChannelCard
        name="Push"
        tone="warning"
        status={t("channels.pushBlocked")}
        detail={t("push.denied")}
      />
    ) : (
      <ChannelCard
        name="Push"
        tone="off"
        status={state === "loading" ? "…" : t("channels.pushUnavailable")}
        action={installButton}
      />
    );

  return (
    <>
      {card}
      {install.dialog}
    </>
  );
};

interface ChannelDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  children: ReactNode;
  onSave: () => void;
  isSaving: boolean;
  canSave: boolean;
}

/** The drawer a channel is set in: inset, from the right (the bottom on a phone). */
const ChannelDrawer = ({
  open,
  onOpenChange,
  title,
  description,
  children,
  onSave,
  isSaving,
  canSave,
}: ChannelDrawerProps) => {
  const tCommon = useTranslations("common");
  const isMobile = useIsMobile();

  return (
    <Drawer position={isMobile ? "bottom" : "right"} open={open} onOpenChange={onOpenChange}>
      <DrawerPopup variant="inset" showCloseButton className="sm:max-w-md">
        <DrawerHeader>
          <DrawerTitle>{title}</DrawerTitle>
          <DrawerDescription>{description}</DrawerDescription>
        </DrawerHeader>
        <DrawerPanel className="flex flex-col gap-xl">{children}</DrawerPanel>
        <DrawerFooter>
          <Button data-dismiss variant="ghost" onClick={() => onOpenChange(false)}>
            {tCommon("cancel")}
          </Button>
          <Button onClick={onSave} isPending={isSaving} disabled={!canSave}>
            {tCommon("save")}
          </Button>
        </DrawerFooter>
      </DrawerPopup>
    </Drawer>
  );
};

const SmsDrawer = ({
  open,
  onOpenChange,
  ownerPhone,
  onSave,
  isSaving,
  smsQuota,
  smsLimitReached,
  smsLow,
  readOnly,
  storeCountry,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ownerPhone: string;
  onSave: (phone: string) => Promise<boolean>;
  isSaving: boolean;
  smsQuota: { remaining: number; totalAvailable: number };
  smsLimitReached: boolean;
  smsLow: boolean;
  readOnly: boolean;
  storeCountry?: string;
}) => {
  const t = useTranslations("dashboard.settings.notifications");
  const inputId = useId();
  const [draft, setDraft] = useState(ownerPhone);
  const [wasOpen, setWasOpen] = useState(open);

  // Each opening starts from the saved number, whoever opened the drawer (the
  // card's button sets `open` directly): a cancelled draft never comes back.
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setDraft(ownerPhone);
  }
  const handleOpenChange = onOpenChange;

  return (
    <ChannelDrawer
      open={open}
      onOpenChange={handleOpenChange}
      title={t("phone.title")}
      description={t("phone.description")}
      onSave={async () => {
        if (await onSave(draft)) onOpenChange(false);
      }}
      isSaving={isSaving}
      canSave={draft !== ownerPhone}
    >
      <div className="grid gap-m">
        <Label htmlFor={inputId}>{t("phone.title")}</Label>
        <PhoneInput
          id={inputId}
          placeholder={t("phone.placeholder")}
          value={draft}
          onChange={setDraft}
          defaultCountry={storeCountry}
          className="min-w-0"
        />
      </div>
      <div className="flex flex-wrap items-center gap-x-m gap-y-xs text-body-m">
        {Number.isFinite(smsQuota.totalAvailable) ? (
          <>
            <span className="text-muted-foreground">{t("sms.quotaLabel")}</span>
            <span className="font-heavy tabular-nums">
              {smsQuota.remaining} / {smsQuota.totalAvailable}
            </span>
            <span className="text-muted-foreground">{t("sms.remaining")}</span>
          </>
        ) : (
          <span className="text-muted-foreground">{t("channels.smsUnlimited")}</span>
        )}
        {(smsLow || smsLimitReached) && (
          <span className="text-warning inline-flex items-center gap-s">
            <WarningIcon className="h-3.5 w-3.5 shrink-0" />
            {smsLimitReached ? t("sms.noCreditsLeft") : t("sms.lowWarning")}
          </span>
        )}
        {/* The SMS page sells top-ups: no way there from the Louez app. */}
        <PurchaseEntry>
          <Button
            variant="ghost"
            size="sm"
            className="-my-xs ms-auto"
            render={
              <Link
                href="/dashboard/sms"
                prefetch={readOnly ? false : undefined}
                onClick={readOnly ? (event) => event.preventDefault() : undefined}
              />
            }
          >
            {smsLimitReached ? t("sms.buyCredits") : t("sms.manage")}
            <ExternalLinkIcon className="h-3.5 w-3.5" aria-hidden />
          </Button>
        </PurchaseEntry>
      </div>
    </ChannelDrawer>
  );
};

const DiscordDrawer = ({
  open,
  onOpenChange,
  webhookUrl,
  onSave,
  isSaving,
  onTest,
  isTesting,
  readOnly,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  webhookUrl: string;
  onSave: (url: string) => Promise<boolean>;
  isSaving: boolean;
  onTest: () => void;
  isTesting: boolean;
  readOnly: boolean;
}) => {
  const t = useTranslations("dashboard.settings.notifications");
  const inputId = useId();
  const [draft, setDraft] = useState(webhookUrl);
  const [wasOpen, setWasOpen] = useState(open);

  // Each opening starts from the saved URL (see the SMS drawer).
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setDraft(webhookUrl);
  }
  const handleOpenChange = onOpenChange;

  return (
    <ChannelDrawer
      open={open}
      onOpenChange={handleOpenChange}
      title={t("discord.title")}
      description={t("discord.description")}
      onSave={async () => {
        if (await onSave(draft)) onOpenChange(false);
      }}
      isSaving={isSaving}
      canSave={draft !== webhookUrl}
    >
      <div className="grid gap-m">
        <Label htmlFor={inputId}>{t("channels.webhookLabel")}</Label>
        <Input
          id={inputId}
          type="url"
          placeholder={t("discord.placeholder")}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          className="min-w-0"
        />
      </div>
      <div className="flex flex-wrap items-center gap-x-xl gap-y-m">
        {webhookUrl !== "" && (
          <Button variant="outline" size="sm" onClick={onTest} isPending={isTesting}>
            {t("discord.test")}
          </Button>
        )}
        <a
          onClick={readOnly ? (event) => event.preventDefault() : undefined}
          href="https://support.discord.com/hc/en-us/articles/228383668-Intro-to-Webhooks"
          target="_blank"
          rel="noopener noreferrer"
          className="text-muted-foreground hover:text-primary-ink inline-flex items-center gap-xs text-body-m underline-offset-4 hover:underline"
        >
          {t("discord.howTo")}
          <ExternalLinkIcon className="h-3.5 w-3.5 shrink-0" aria-hidden />
        </a>
      </div>
    </ChannelDrawer>
  );
};
