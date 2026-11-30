'use client'

import { useState, useTransition, useMemo, useCallback, useId } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { toastManager } from '@louez/ui'
import { Lock, Pencil } from 'lucide-react'

import { Button } from '@louez/ui'
import { Switch } from '@louez/ui'
import { Label } from '@louez/ui'
import { Card, CardContent } from '@louez/ui'
import { ArrowRightIcon, ExternalLinkIcon, StarIcon, ZapIcon } from '@louez/ui/icons'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@louez/ui'

import { FloatingSaveBar } from '@/components/dashboard/floating-save-bar'
import { FeatureBanner } from '@/components/dashboard/shared/feature-intro/feature-banner'
import { FeatureIntro } from '@/components/dashboard/shared/feature-intro/feature-intro'
import { ReviewBoosterVisual } from '@/components/dashboard/shared/feature-intro/review-booster-visual'
import { SettingsRow, SettingsSection } from '@/components/dashboard/settings-section'
import { GooglePlaceSearch } from './google-place-search'
import { NotificationTemplateSheet } from '@/components/dashboard/notification-template-sheet'
import { updateReviewBoosterSettings, updateReviewBoosterTemplate, getReviewBoosterTemplate } from './actions'
import { defaultReviewBoosterSettings } from '@louez/validations'
import type { ReviewBoosterSettings, StoreTheme, CustomerNotificationTemplate } from '@louez/types'
import type { EmailLocale } from '@/lib/email/i18n'

interface Store {
  id: string
  slug: string
  name: string
  logoUrl?: string | null
  darkLogoUrl?: string | null
  email?: string | null
  phone?: string | null
  address?: string | null
  theme?: StoreTheme | null
  reviewBoosterSettings: ReviewBoosterSettings | null
}

interface ReviewBoosterFormProps {
  store: Store
  hasFeatureAccess: boolean
  planSlug: string
  storeLocale: EmailLocale
}

// Hours between the return and the message.
const DELAY_OPTIONS = [1, 6, 12, 24, 48, 72]

export function ReviewBoosterForm({
  store,
  hasFeatureAccess,
  storeLocale,
}: ReviewBoosterFormProps) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const t = useTranslations('dashboard.settings.reviewBooster')
  const fieldId = useId()

  const initialSettingsRef = useMemo(
    () => store.reviewBoosterSettings || defaultReviewBoosterSettings,
    [store.reviewBoosterSettings]
  )

  const [settings, setSettings] = useState<ReviewBoosterSettings>(initialSettingsRef)

  // Deep comparison for dirty state
  const isDirty = useMemo(() => {
    return JSON.stringify(settings) !== JSON.stringify(initialSettingsRef)
  }, [settings, initialSettingsRef])

  const handleReset = useCallback(() => {
    setSettings(initialSettingsRef)
  }, [initialSettingsRef])

  // Template customization state
  const [templateSheetOpen, setTemplateSheetOpen] = useState(false)
  const [editingTemplate, setEditingTemplate] = useState<CustomerNotificationTemplate | null>(null)

  const updateSetting = <K extends keyof ReviewBoosterSettings>(
    key: K,
    value: ReviewBoosterSettings[K]
  ) => {
    setSettings((prev) => ({ ...prev, [key]: value }))
  }

  const handlePlaceSelect = (place: {
    placeId: string
    name: string
    address: string
    rating: number | null
    reviewCount: number | null
  }) => {
    setSettings((prev) => ({
      ...prev,
      googlePlaceId: place.placeId,
      googlePlaceName: place.name,
      googlePlaceAddress: place.address,
      googleRating: place.rating,
      googleReviewCount: place.reviewCount,
      enabled: true,
    }))
  }

  const handlePlaceClear = () => {
    setSettings((prev) => ({
      ...prev,
      googlePlaceId: null,
      googlePlaceName: null,
      googlePlaceAddress: null,
      googleRating: null,
      googleReviewCount: null,
      enabled: false,
      displayReviewsOnStorefront: false,
      showReviewPromptInPortal: false,
    }))
  }

  const onSubmit = () => {
    startTransition(async () => {
      const result = await updateReviewBoosterSettings(settings)
      if (result.error) {
        toastManager.add({ title: t('error'), type: 'error' })
        return
      }
      toastManager.add({ title: t('saved'), type: 'success' })
      router.refresh()
    })
  }

  const handleUpgrade = () => {
    router.push('/dashboard/settings/subscription')
  }

  const handleOpenTemplateSheet = async () => {
    const result = await getReviewBoosterTemplate()
    if (!result.error) {
      setEditingTemplate(result.template || {})
    }
    setTemplateSheetOpen(true)
  }

  const handleSaveTemplate = async (template: CustomerNotificationTemplate) => {
    const result = await updateReviewBoosterTemplate(template)
    if (result.error) {
      toastManager.add({ title: t('error'), type: 'error' })
    } else {
      toastManager.add({ title: t('templateSaved'), type: 'success' })
    }
    setTemplateSheetOpen(false)
    setEditingTemplate(null)
  }

  // Store info for preview
  const storeInfo = {
    name: store.name,
    logoUrl: store.logoUrl,
    darkLogoUrl: store.darkLogoUrl,
    email: store.email,
    phone: store.phone,
    address: store.address,
    theme: store.theme,
  }

  const delayLabel = (hours: number) => t('delayOption', { hours })

  // The delay of a thank-you message, shown under its switch once it is on.
  const renderDelay = (key: 'emailDelayHours' | 'smsDelayHours') => {
    const id = `${fieldId}-${key}`
    return (
      <div className="flex flex-col gap-2 @md/section:flex-row @md/section:items-center @md/section:gap-3">
        <Label htmlFor={id} className="text-muted-foreground font-normal">
          {t('delayHours')}
        </Label>
        <Select
          value={settings[key].toString()}
          onValueChange={(value) => {
            if (value !== null) updateSetting(key, parseInt(value))
          }}
          disabled={isPending}
        >
          <SelectTrigger id={id} className="w-full @md/section:w-auto">
            <SelectValue>{delayLabel(settings[key])}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {DELAY_OPTIONS.map((hours) => (
              <SelectItem key={hours} value={hours.toString()} label={delayLabel(hours)}>
                {delayLabel(hours)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    )
  }

  // Locked state for Start plan
  if (!hasFeatureAccess) {
    return (
      <div className="space-y-4 sm:space-y-6">
        {/* Locked Banner */}
        <Card className="@container/section border-primary/20 bg-gradient-to-br from-primary/5 via-transparent to-transparent">
          <CardContent className="p-6">
            <div className="flex flex-col items-start justify-between gap-4 @lg/section:flex-row @lg/section:items-center">
              <div className="flex min-w-0 items-start gap-4">
                <div aria-hidden="true" className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 flex-shrink-0">
                  <StarIcon className="h-6 w-6 text-primary-ink" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-semibold text-lg">{t('locked.title')}</h3>
                  <p className="text-sm text-muted-foreground mt-1">
                    {t('locked.description')}
                  </p>
                </div>
              </div>
              <Button onClick={handleUpgrade} className="w-full gap-2 flex-shrink-0 @lg/section:w-auto">
                <ZapIcon className="h-4 w-4" />
                {t('locked.upgrade')}
                <ArrowRightIcon className="h-4 w-4" />
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Preview of the settings, locked */}
        <div className="relative overflow-hidden rounded-xl">
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-background/80 backdrop-blur-[2px]">
            <div className="text-center p-6">
              <Lock aria-hidden="true" className="h-8 w-8 mx-auto mb-3 text-muted-foreground" />
              <p className="font-medium">{t('locked.featureLocked')}</p>
              <p className="text-sm text-muted-foreground mt-1">
                {t('locked.upgradeToUnlock')}
              </p>
            </div>
          </div>
          <div inert className="pointer-events-none opacity-50">
            <SettingsSection>
              <SettingsRow
                layout="stack"
                label={t('searchPlace')}
                control={<div className="h-10 rounded-md border bg-well" />}
              />
              <SettingsRow layout="inline" label={t('displayOnStorefront')} control={<Switch disabled />} />
              <SettingsRow layout="inline" label={t('showPromptInPortal')} control={<Switch disabled />} />
            </SettingsSection>
          </div>
        </div>
      </div>
    )
  }

  const anyMessageOn = settings.autoSendThankYouEmail || settings.autoSendThankYouSms

  // Nothing linked yet, saved or picked: the feature is presented, and the
  // Google search is its one action.
  const showsIntro = !settings.googlePlaceId && !initialSettingsRef.googlePlaceId
  // Linked but no thank-you turned on (as saved): one step left.
  const showsLinkedBanner =
    Boolean(initialSettingsRef.googlePlaceId && settings.googlePlaceId) &&
    !initialSettingsRef.autoSendThankYouEmail &&
    !initialSettingsRef.autoSendThankYouSms

  const placeSearchProps = {
    selectedPlace: {
      placeId: settings.googlePlaceId,
      name: settings.googlePlaceName,
      address: settings.googlePlaceAddress,
      rating: settings.googleRating,
      reviewCount: settings.googleReviewCount,
    },
    onPlaceSelect: handlePlaceSelect,
    onPlaceClear: handlePlaceClear,
    disabled: isPending,
  }

  // Full access for Pro/Ultra plans
  return (
    <div className="min-w-0 space-y-4 sm:space-y-6">
      {showsIntro ? (
        <FeatureIntro
          tags={[
            { label: t('intro.tagIncluded') },
            { label: t('intro.tagOptional'), tone: 'neutral' },
          ]}
          title={t('intro.title')}
          description={t('intro.description')}
          benefits={[
            t('intro.benefits.request'),
            t('intro.benefits.link'),
            t('intro.benefits.display'),
          ]}
          visual={<ReviewBoosterVisual />}
          action={
            <div className="min-w-0">
              <label
                htmlFor={`${fieldId}-placeSearch`}
                className="mb-2.5 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm font-extrabold"
              >
                {t('intro.searchLabel')}
                <span className="text-muted-foreground text-[12.5px] font-medium">
                  {t('intro.searchLabelHint')}
                </span>
              </label>
              <GooglePlaceSearch
                {...placeSearchProps}
                variant="prominent"
                inputId={`${fieldId}-placeSearch`}
                describedBy={`${fieldId}-placeSearchHelp`}
              />
              <p id={`${fieldId}-placeSearchHelp`} className="text-muted-foreground mt-2 text-[12.5px]">
                {t('intro.searchHelp')}
              </p>
            </div>
          }
          steps={[
            {
              title: t('intro.steps.link.title'),
              description: t('intro.steps.link.description'),
              status: 'here',
            },
            {
              title: t('intro.steps.timing.title'),
              description: t('intro.steps.timing.description'),
            },
            {
              title: t('intro.steps.display.title'),
              description: t('intro.steps.display.description'),
            },
          ]}
          trust={[
            { text: t('intro.trust.consent') },
            { text: t('intro.trust.once') },
            { text: t('intro.trust.yours') },
          ]}
        />
      ) : (
        <>
          {showsLinkedBanner && (
            <div className="@container/feature min-w-0">
              <FeatureBanner
                tone="ok"
                title={t('intro.linkedTitle')}
                description={t('intro.linkedDescription')}
              />
            </div>
          )}

          {/* The Google listing every other setting depends on */}
          <SettingsSection>
            <SettingsRow
              layout="stack"
              label={t('searchPlace')}
              description={t('searchPlaceDescription')}
              control={<GooglePlaceSearch {...placeSearchProps} />}
            />
          </SettingsSection>
        </>
      )}

      {/* Feature Toggles - Only show if a place is selected */}
      {settings.googlePlaceId && (
        <>
          <SettingsSection title={t('displaySettings')}>
            <SettingsRow
              layout="inline"
              label={t('displayOnStorefront')}
              description={t('displayOnStorefrontDesc')}
              htmlFor={`${fieldId}-displayOnStorefront`}
              labelId={`${fieldId}-displayOnStorefront-label`}
              control={
                <Switch
                  id={`${fieldId}-displayOnStorefront`}
                  aria-labelledby={`${fieldId}-displayOnStorefront-label`}
                  checked={settings.displayReviewsOnStorefront}
                  onCheckedChange={(checked) =>
                    updateSetting('displayReviewsOnStorefront', checked)
                  }
                  disabled={isPending}
                />
              }
            >
              {settings.displayReviewsOnStorefront && (
                <a
                  href={`/${store.slug}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 text-sm font-medium text-primary-ink underline-offset-4 hover:underline"
                >
                  <ExternalLinkIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {t('previewOnStorefront')}
                </a>
              )}
            </SettingsRow>

            <SettingsRow
              layout="inline"
              label={t('showPromptInPortal')}
              description={t('showPromptInPortalDesc')}
              htmlFor={`${fieldId}-showPromptInPortal`}
              labelId={`${fieldId}-showPromptInPortal-label`}
              control={
                <Switch
                  id={`${fieldId}-showPromptInPortal`}
                  aria-labelledby={`${fieldId}-showPromptInPortal-label`}
                  checked={settings.showReviewPromptInPortal}
                  onCheckedChange={(checked) =>
                    updateSetting('showReviewPromptInPortal', checked)
                  }
                  disabled={isPending}
                />
              }
            />
          </SettingsSection>

          <SettingsSection
            title={t('automationSettings')}
            description={t('automationSettingsDescription')}
          >
            <SettingsRow
              layout="inline"
              label={t('autoEmail')}
              description={t('autoEmailDesc')}
              htmlFor={`${fieldId}-autoEmail`}
              control={
                <Switch
                  id={`${fieldId}-autoEmail`}
                  checked={settings.autoSendThankYouEmail}
                  onCheckedChange={(checked) =>
                    updateSetting('autoSendThankYouEmail', checked)
                  }
                  disabled={isPending}
                />
              }
            >
              {settings.autoSendThankYouEmail && renderDelay('emailDelayHours')}
            </SettingsRow>

            <SettingsRow
              layout="inline"
              label={t('autoSms')}
              description={t('autoSmsDesc')}
              htmlFor={`${fieldId}-autoSms`}
              control={
                <Switch
                  id={`${fieldId}-autoSms`}
                  checked={settings.autoSendThankYouSms}
                  onCheckedChange={(checked) =>
                    updateSetting('autoSendThankYouSms', checked)
                  }
                  disabled={isPending}
                />
              }
            >
              {settings.autoSendThankYouSms && renderDelay('smsDelayHours')}
            </SettingsRow>

            {/* One message, written once for both channels (the sheet has an email and an SMS tab). */}
            {anyMessageOn && (
              <SettingsRow
                label={t('templateLabel')}
                description={t('templateDescription')}
              >
                <Button
                  variant="outline"
                  onClick={handleOpenTemplateSheet}
                  className="w-full gap-2 @md/section:w-auto"
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('customizeTemplate')}
                </Button>
              </SettingsRow>
            )}
          </SettingsSection>
        </>
      )}

      <FloatingSaveBar
        isDirty={isDirty}
        isLoading={isPending}
        onReset={handleReset}
        onSubmit={onSubmit}
      />

      {/* Template Sheet */}
      <NotificationTemplateSheet
        open={templateSheetOpen}
        onOpenChange={setTemplateSheetOpen}
        eventType="thank_you_review"
        template={editingTemplate || undefined}
        onSave={handleSaveTemplate}
        locale={storeLocale}
        store={storeInfo}
      />
    </div>
  )
}
