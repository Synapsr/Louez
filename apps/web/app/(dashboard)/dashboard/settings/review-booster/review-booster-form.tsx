"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { useFormatter, useTranslations } from "next-intl";
import { Pencil } from "lucide-react";

import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
  Card,
  CardContent,
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  toastManager,
} from "@louez/ui";
import type { GooglePlace } from "@louez/api/contracts/review-booster";
import { ExternalLinkIcon, StarIcon, StoreIcon } from "@louez/ui/icons";
import type { CustomerNotificationTemplate, ReviewBoosterSettings, StoreTheme } from "@louez/types";
import { defaultReviewBoosterSettings } from "@louez/validations";

import {
  NotificationTemplateSheet,
  THANK_YOU_SMS,
} from "@/components/dashboard/notification-template-sheet";
import { PRO_UPGRADE_HREF } from "@/app/(dashboard)/dashboard/subscription/util.plan-button";
import { ExtraFeatureBadge } from "@/components/dashboard/extra-feature-badge";
import { SettingsRow, SettingsSection } from "@/components/dashboard/settings-section";
import { FeatureBanner } from "@/components/dashboard/shared/feature-intro/feature-banner";
import type { EmailLocale } from "@/lib/email/i18n";

import { reviewBoosterMutations } from "@/lib/queries/review-booster.queries";

import { GooglePlaceSearch } from "./google-place-search";
import { PurchaseEntry } from "@/components/native/purchase-entry";
import { usePurchasesAllowed } from "@/hooks/use-purchases-allowed";

interface Store {
  id: string;
  slug: string;
  name: string;
  logoUrl?: string | null;
  darkLogoUrl?: string | null;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  theme?: StoreTheme | null;
  reviewBoosterSettings: ReviewBoosterSettings | null;
}

interface ReviewBoosterFormProps {
  store: Store;
  /** The linked listing, when Google no longer knows it. */
  gonePlaceId?: string | null;
  hasFeatureAccess: boolean;
  /** This instance has a Google Places API key: without one, no listing can be searched for. */
  googlePlacesConfigured: boolean;
  hasAutomationAccess: boolean;
  /** The store has the automation in addition to its plan. */
  automationIsExtra: boolean;
  planSlug: string;
  storeLocale: EmailLocale;
}

// Hours between the return and the message.
const DELAY_OPTIONS = [1, 6, 12, 24, 48, 72];

const placeFields = (place: GooglePlace | null) => ({
  googlePlaceId: place?.placeId ?? null,
  googlePlaceName: place?.name ?? null,
  googlePlaceAddress: place?.address ?? null,
  googleRating: place?.rating ?? null,
  googleReviewCount: place?.reviewCount ?? null,
});

export function ReviewBoosterForm({
  store,
  gonePlaceId = null,
  hasFeatureAccess,
  googlePlacesConfigured,
  hasAutomationAccess,
  automationIsExtra,
  storeLocale,
}: ReviewBoosterFormProps) {
  const router = useRouter();
  const format = useFormatter();
  const t = useTranslations("dashboard.settings.reviewBooster");
  const tc = useTranslations("common");
  const tErrors = useTranslations("errors");
  // Inside the Louez app a locked feature states it is not in the plan, with
  // no word of unlocking it (lib/native/purchases.ts).
  const purchasesAllowed = usePurchasesAllowed();
  const fieldId = useId();

  // Every change is saved at once: this is what is saved, or being saved.
  const [settings, setSettings] = useState<ReviewBoosterSettings>(
    store.reviewBoosterSettings || defaultReviewBoosterSettings,
  );
  const [template, setTemplate] = useState<CustomerNotificationTemplate>(
    store.reviewBoosterSettings?.template ?? {},
  );
  const [changeOpen, setChangeOpen] = useState(false);
  // Unlinking saves at once and switches off what shows the listing: asked first.
  const [unlinkConfirmOpen, setUnlinkConfirmOpen] = useState(false);
  const [templateOpen, setTemplateOpen] = useState(false);

  const saveTemplateMutation = useMutation(reviewBoosterMutations.updateTemplate());
  const saveMutation = useMutation({
    ...reviewBoosterMutations.updateSettings(),
    onSuccess: () => {
      toastManager.add({ title: t("saved"), type: "success" });
      router.refresh();
    },
  });
  const isPending = saveMutation.isPending;

  const save = (next: ReviewBoosterSettings) => {
    const previous = settings;
    setSettings(next);
    saveMutation.mutate(next, {
      onError: () => {
        setSettings(previous);
        toastManager.add({ title: t("error"), type: "error" });
      },
    });
  };

  const update = <K extends keyof ReviewBoosterSettings>(key: K, value: ReviewBoosterSettings[K]) =>
    save({ ...settings, [key]: value });

  const linkPlace = (place: GooglePlace) => {
    save({ ...settings, ...placeFields(place), enabled: true });
    setChangeOpen(false);
  };

  // Without a listing nothing can link to it: what shows it goes off too.
  const unlinkPlace = () => {
    save({
      ...settings,
      ...placeFields(null),
      enabled: false,
      autoSendThankYouEmail: false,
      autoSendThankYouSms: false,
      displayReviewsOnStorefront: false,
      showReviewPromptInPortal: false,
    });
    setChangeOpen(false);
  };

  const handleSaveTemplate = async (next: CustomerNotificationTemplate) => {
    try {
      await saveTemplateMutation.mutateAsync(next);
      setTemplate(next);
      toastManager.add({ title: t("templateSaved"), type: "success" });
      router.refresh();
    } catch {
      toastManager.add({ title: t("error"), type: "error" });
    }
    setTemplateOpen(false);
  };

  // Locked state for Start plan
  if (!hasFeatureAccess) {
    return (
      <div className="space-y-xl sm:space-y-xxl">
        <Card className="@container/section">
          <CardContent className="p-xxl">
            <div className="flex flex-col items-start justify-between gap-xl @lg/section:flex-row @lg/section:items-center">
              <div className="min-w-0">
                <h3 className="text-body-l font-heavy">
                  {t(purchasesAllowed ? "locked.title" : "locked.titleInApp")}
                </h3>
                <p className="text-muted-foreground mt-xs text-body-m">{t("locked.description")}</p>
              </div>
              {/* Straight to Pro's confirmation, the first plan with the booster. */}
              <PurchaseEntry>
                <Button
                  render={<Link href={PRO_UPGRADE_HREF} />}
                  className="w-full shrink-0 @lg/section:w-auto"
                >
                  {t("locked.upgrade")}
                </Button>
              </PurchaseEntry>
            </div>
          </CardContent>
        </Card>

        {/* What it would set, dimmed and out of reach: the card above says why. */}
        <div className="relative overflow-hidden corner-l">
          <div inert className="pointer-events-none opacity-50">
            <SettingsSection>
              <SettingsRow
                layout="stack"
                label={t("searchPlace")}
                control={<div className="bg-muted h-10 corner-s edge-s" />}
              />
              <SettingsRow
                layout="inline"
                label={t("displayOnStorefront")}
                control={<Switch disabled />}
              />
              <SettingsRow
                layout="inline"
                label={t("showPromptInPortal")}
                control={<Switch disabled />}
              />
            </SettingsSection>
          </div>
        </div>
      </div>
    );
  }

  // Nothing linked, and this instance has no Google Places key: say it,
  // instead of a search that cannot answer.
  if (!settings.googlePlaceId && !googlePlacesConfigured) {
    return (
      <SettingsSection>
        <div className="flex min-w-0 items-start gap-l">
          <span
            aria-hidden="true"
            className="bg-muted flex size-11 shrink-0 items-center justify-center corner-m"
          >
            <StoreIcon className="text-muted-foreground size-5" />
          </span>
          <div className="min-w-0 space-y-xs">
            <h3 className="text-body-l font-heavy">{t("connect.title")}</h3>
            <p className="text-muted-foreground max-w-prose text-body-m">
              {tErrors("googlePlacesNotConfigured")}
            </p>
          </div>
        </div>
      </SettingsSection>
    );
  }

  // Nothing linked: the Google search is the page's one action.
  if (!settings.googlePlaceId) {
    return (
      <SettingsSection
        title={<label htmlFor={`${fieldId}-placeSearch`}>{t("connect.title")}</label>}
        description={t("searchPlaceDescription")}
      >
        <GooglePlaceSearch
          inputId={`${fieldId}-placeSearch`}
          onPlaceSelect={linkPlace}
          disabled={isPending}
        />
      </SettingsSection>
    );
  }

  // Another listing linked since the page was read is not the one that is gone.
  const isListingGone = gonePlaceId === settings.googlePlaceId;
  const anyMessageOn = settings.autoSendThankYouEmail || settings.autoSendThankYouSms;
  // The message as the customer reads it, on one line: the store's name in,
  // the link left out.
  const messageExcerpt = (template.smsMessage || THANK_YOU_SMS[storeLocale] || THANK_YOU_SMS.en)
    .replaceAll("{storeName}", store.name)
    .replace(/\{\w+\}/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const googleUrl = `https://www.google.com/maps/place/?q=place_id:${settings.googlePlaceId}`;

  const delayLabel = (hours: number) => t("delayOption", { hours });
  const channelControl = (
    on: boolean,
    toggleKey: "autoSendThankYouEmail" | "autoSendThankYouSms",
    delayKey: "emailDelayHours" | "smsDelayHours",
  ) => (
    <div className="flex items-center gap-l">
      {on && (
        <Select
          value={settings[delayKey].toString()}
          onValueChange={(value) => {
            if (value !== null) update(delayKey, parseInt(value));
          }}
          disabled={isPending}
        >
          <SelectTrigger aria-label={t("delayHours")} className="w-auto">
            <SelectValue>{delayLabel(settings[delayKey])}</SelectValue>
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            {DELAY_OPTIONS.map((hours) => (
              <SelectItem key={hours} value={hours.toString()} label={delayLabel(hours)}>
                {delayLabel(hours)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      <Switch
        id={`${fieldId}-${toggleKey}`}
        checked={on}
        onCheckedChange={(checked) => update(toggleKey, checked)}
        disabled={isPending}
      />
    </div>
  );

  return (
    <div className="min-w-0 space-y-xl sm:space-y-xxl">
      {isListingGone && (
        <div className="@container/feature min-w-0">
          <FeatureBanner
            tone="alert"
            title={t("listingGone.title")}
            description={t("listingGone.description")}
            actions={
              <Button onClick={() => setChangeOpen(true)} disabled={isPending}>
                {t("listingGone.action")}
              </Button>
            }
          />
        </div>
      )}

      {/* Linked, no thank-you on yet: one step left (when automated follow-ups are included). */}
      {hasAutomationAccess && !anyMessageOn && !isListingGone && (
        <div className="@container/feature min-w-0">
          <FeatureBanner
            tone="ok"
            title={t("intro.linkedTitle")}
            description={t("intro.linkedDescription")}
          />
        </div>
      )}

      {/* The Google listing every other setting depends on. */}
      <SettingsSection>
        <div className="flex min-w-0 flex-col gap-l @md/section:flex-row @md/section:items-center @md/section:justify-between @md/section:gap-xxl">
          <div className="flex min-w-0 items-center gap-l">
            <span
              aria-hidden="true"
              className="bg-muted flex size-11 shrink-0 items-center justify-center corner-m"
            >
              <StoreIcon className="size-5" />
            </span>
            {/* The name opens the listing on Google: no separate link line. */}
            <div className="min-w-0">
              <a
                href={googleUrl}
                target="_blank"
                rel="noopener noreferrer"
                title={t("viewOnGoogle")}
                className="group/place inline-flex max-w-full min-w-0 items-center gap-xs font-medium underline-offset-4 hover:underline"
              >
                <span className="truncate">{settings.googlePlaceName}</span>
                <ExternalLinkIcon
                  aria-hidden="true"
                  className="text-muted-foreground group-hover/place:text-foreground size-3.5 shrink-0"
                />
                <span className="sr-only">{t("viewOnGoogle")}</span>
              </a>
              <p className="text-muted-foreground truncate text-body-s">
                {settings.googlePlaceAddress}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center justify-between gap-xl">
            {settings.googleRating !== null && (
              <div className="text-end">
                <p className="flex items-center justify-end gap-xs text-display-xxs font-heavy tabular-nums">
                  <StarIcon aria-hidden="true" className="fill-rating text-rating size-5" />
                  {format.number(settings.googleRating, {
                    minimumFractionDigits: 1,
                    maximumFractionDigits: 1,
                  })}
                </p>
                {settings.googleReviewCount !== null && (
                  <p className="text-muted-foreground text-body-s">
                    {t("reviewCount", { count: settings.googleReviewCount })}
                  </p>
                )}
              </div>
            )}
            <Button variant="outline" onClick={() => setChangeOpen(true)} disabled={isPending}>
              {t("changePlace")}
            </Button>
          </div>
        </div>
      </SettingsSection>

      <SettingsSection title={t("displaySettings")}>
        <SettingsRow
          layout="inline"
          label={t("displayOnStorefront")}
          description={t("displayOnStorefrontDesc")}
          htmlFor={`${fieldId}-displayOnStorefront`}
          labelId={`${fieldId}-displayOnStorefront-label`}
          control={
            <Switch
              id={`${fieldId}-displayOnStorefront`}
              aria-labelledby={`${fieldId}-displayOnStorefront-label`}
              checked={settings.displayReviewsOnStorefront}
              onCheckedChange={(checked) => update("displayReviewsOnStorefront", checked)}
              disabled={isPending}
            />
          }
        >
          {settings.displayReviewsOnStorefront && (
            <Button
              variant="outline"
              size="sm"
              render={<a href={`/${store.slug}`} target="_blank" rel="noopener noreferrer" />}
            >
              <ExternalLinkIcon aria-hidden="true" />
              {t("previewOnStorefront")}
            </Button>
          )}
        </SettingsRow>

        <SettingsRow
          layout="inline"
          label={t("showPromptInPortal")}
          description={t("showPromptInPortalDesc")}
          htmlFor={`${fieldId}-showPromptInPortal`}
          labelId={`${fieldId}-showPromptInPortal-label`}
          control={
            <Switch
              id={`${fieldId}-showPromptInPortal`}
              aria-labelledby={`${fieldId}-showPromptInPortal-label`}
              checked={settings.showReviewPromptInPortal}
              onCheckedChange={(checked) => update("showReviewPromptInPortal", checked)}
              disabled={isPending}
            />
          }
        />
      </SettingsSection>

      {hasAutomationAccess ? (
        <SettingsSection
          title={t("automationSettings")}
          description={t("automationSettingsDescription")}
          action={automationIsExtra ? <ExtraFeatureBadge /> : undefined}
        >
          <SettingsRow
            layout="inline"
            label={t("channels.email")}
            htmlFor={`${fieldId}-autoSendThankYouEmail`}
            control={channelControl(
              settings.autoSendThankYouEmail,
              "autoSendThankYouEmail",
              "emailDelayHours",
            )}
          />
          <SettingsRow
            layout="inline"
            label={t("channels.sms")}
            description={t("channels.smsCredits")}
            htmlFor={`${fieldId}-autoSendThankYouSms`}
            control={channelControl(
              settings.autoSendThankYouSms,
              "autoSendThankYouSms",
              "smsDelayHours",
            )}
          />
          {/* One message, written once for both channels (the sheet has an email and an SMS tab). */}
          <SettingsRow
            label={t("templateLabel")}
            description={<span className="line-clamp-2 italic">« {messageExcerpt} »</span>}
            control={
              <Button
                variant="outline"
                onClick={() => setTemplateOpen(true)}
                className="w-full gap-m @md/section:w-auto"
              >
                <Pencil className="size-3.5" aria-hidden="true" />
                {t("customizeTemplate")}
              </Button>
            }
          />
        </SettingsSection>
      ) : (
        <div className="space-y-l">
          <Card className="@container/section">
            <CardContent className="p-xxl">
              <div className="flex flex-col items-start justify-between gap-xl @lg/section:flex-row @lg/section:items-center">
                <div className="min-w-0">
                  <h3 className="text-body-l font-heavy">
                    {t(purchasesAllowed ? "lockedAutomation.title" : "lockedAutomation.titleInApp")}
                  </h3>
                  <p className="text-muted-foreground mt-xs text-body-m">
                    {t(
                      purchasesAllowed
                        ? "lockedAutomation.description"
                        : "lockedAutomation.descriptionInApp",
                    )}
                  </p>
                </div>
                <PurchaseEntry>
                  <Button
                    render={<Link href={PRO_UPGRADE_HREF} />}
                    className="w-full shrink-0 @lg/section:w-auto"
                  >
                    {t("lockedAutomation.upgrade")}
                  </Button>
                </PurchaseEntry>
              </div>
            </CardContent>
          </Card>

          <div className="relative overflow-hidden corner-l">
            <div inert className="pointer-events-none opacity-50">
              <SettingsSection
                title={t("automationSettings")}
                description={t("automationSettingsDescription")}
              >
                <SettingsRow
                  layout="inline"
                  label={t("channels.email")}
                  control={<Switch disabled checked={false} />}
                />
                <SettingsRow
                  layout="inline"
                  label={t("channels.sms")}
                  description={t("channels.smsCredits")}
                  control={<Switch disabled checked={false} />}
                />
              </SettingsSection>
            </div>
          </div>
        </div>
      )}

      <Dialog open={changeOpen} onOpenChange={setChangeOpen}>
        <DialogPopup className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("changeDialog.title")}</DialogTitle>
            {/* Without a Google Places key no other listing can be found: unlinking still works. */}
            <DialogDescription>
              {googlePlacesConfigured
                ? t("intro.searchHelp")
                : tErrors("googlePlacesNotConfigured")}
            </DialogDescription>
          </DialogHeader>
          {googlePlacesConfigured && (
            <DialogPanel>
              <GooglePlaceSearch autoFocus onPlaceSelect={linkPlace} disabled={isPending} />
            </DialogPanel>
          )}
          <DialogFooter>
            <Button data-dismiss variant="ghost" onClick={() => setChangeOpen(false)}>
              {tc("cancel")}
            </Button>
            <Button
              variant="destructive-ghost"
              onClick={() => setUnlinkConfirmOpen(true)}
              disabled={isPending}
            >
              {t("changeDialog.unlink")}
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      <AlertDialog open={unlinkConfirmOpen} onOpenChange={setUnlinkConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("changeDialog.unlinkConfirmTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("changeDialog.unlinkConfirmDescription")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="ghost" />}>{tc("cancel")}</AlertDialogClose>
            <AlertDialogClose render={<Button variant="destructive" />} onClick={unlinkPlace}>
              {t("changeDialog.unlink")}
            </AlertDialogClose>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <NotificationTemplateSheet
        open={templateOpen}
        onOpenChange={setTemplateOpen}
        eventType="thank_you_review"
        template={template}
        onSave={handleSaveTemplate}
        locale={storeLocale}
        store={{
          name: store.name,
          logoUrl: store.logoUrl,
          email: store.email,
          phone: store.phone,
          address: store.address,
          theme: store.theme,
        }}
      />
    </div>
  );
}
