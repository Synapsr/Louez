'use client'

import { useCallback, useRef, useState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import {
  ArrowLeft,
  CheckCircle,
  AlertTriangle,
  FileText,
  ImageIcon,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react'
import { cn } from '@louez/utils'
import { Button, MediaLightbox } from '@louez/ui'
import { Badge } from '@louez/ui'
import { Card, CardContent, CardHeader, CardTitle } from '@louez/ui'
import {
  PageHeader,
  PageHeaderContent,
  PageHeaderDescription,
  PageHeaderTitle,
} from '@louez/ui/components/page-header'
import { SegmentedControl, SegmentedControlItem } from '@louez/ui/components/segmented-control'
import { formatStoreDate } from '@/lib/utils/store-date'
import { useFormatLocale } from '@/hooks/use-format-locale'
import { useStoreTimezone } from '@/contexts/store-context'
import type { ConditionRating } from '@louez/types'

interface InspectionPhoto {
  id: string
  url: string
  thumbnailUrl: string | null
  caption: string | null
}

interface InspectionItem {
  id: string
  productName: string
  unitIdentifier: string | null
  condition: ConditionRating
  notes: string | null
  photos: InspectionPhoto[]
}

interface InspectionData {
  id: string
  type: 'departure' | 'return'
  status: 'draft' | 'completed' | 'signed'
  hasDamage: boolean
  notes: string | null
  createdAt: Date
  signedAt: Date | null
  hasSignature: boolean
  items: InspectionItem[]
}

interface ComparisonViewProps {
  reservationId: string
  reservationNumber: string
  customerName: string
  departure: InspectionData | null
  return_: InspectionData | null
  readOnly?: boolean
}

type InspectionLayout = 'desktop' | 'mobile'

const DEFAULT_PHOTO_ASPECT_RATIO = 4 / 3

const CONDITION_VARIANTS: Record<ConditionRating, 'success' | 'progress' | 'review' | 'failed'> = {
  excellent: 'success',
  good: 'progress',
  fair: 'review',
  damaged: 'failed',
}

const formatInspectionItemName = (item: InspectionItem) =>
  item.unitIdentifier
    ? `${item.productName} — ${item.unitIdentifier}`
    : item.productName

const inspectionItemsMatch = (
  departureItem: InspectionItem,
  returnItem: InspectionItem
) => {
  if (departureItem.productName !== returnItem.productName) {
    return false
  }

  if (departureItem.unitIdentifier !== null || returnItem.unitIdentifier !== null) {
    return departureItem.unitIdentifier === returnItem.unitIdentifier
  }

  return true
}

export function ComparisonView({
  reservationId,
  reservationNumber,
  customerName,
  departure,
  return_,
  readOnly = false,
}: ComparisonViewProps) {
  const t = useTranslations('dashboard.settings.inspection')
  const tCommon = useTranslations('common')
  const { intl: formatLocale } = useFormatLocale()
  const timezone = useStoreTimezone()
  const [activeTab, setActiveTab] = useState<'departure' | 'return'>(
    departure ? 'departure' : 'return'
  )
  // `viewer` outlives `isViewerOpen`: the closing animation flies back to the
  // thumbnail of the photo on screen.
  const [viewer, setViewer] = useState<{
    photos: InspectionPhoto[]
    index: number
    sourcePrefix: string
  } | null>(null)
  const [isViewerOpen, setIsViewerOpen] = useState(false)
  const [aspectRatios, setAspectRatios] = useState<Record<string, number>>({})
  // Each photo appears in the desktop and the mobile layout, and the same demo
  // photo id in both inspections: the key carries the layout and the side.
  const thumbnailsRef = useRef(new Map<string, HTMLElement>())

  const resolveViewerSource = useCallback(
    (_index: number, photo: InspectionPhoto) =>
      viewer ? (thumbnailsRef.current.get(`${viewer.sourcePrefix}:${photo.id}`) ?? null) : null,
    [viewer]
  )

  const getViewerAspectRatio = useCallback(
    (photo: InspectionPhoto) => aspectRatios[photo.url] ?? DEFAULT_PHOTO_ASPECT_RATIO,
    [aspectRatios]
  )

  const rememberAspectRatio = (url: string, node: HTMLImageElement) => {
    if (!node.naturalWidth || !node.naturalHeight) return
    setAspectRatios((current) =>
      current[url] ? current : { ...current, [url]: node.naturalWidth / node.naturalHeight }
    )
  }

  // Find condition changes between departure and return
  const getConditionChanges = () => {
    if (!departure || !return_) return []

    const changes: Array<{
      productName: string
      departureCondition: ConditionRating
      returnCondition: ConditionRating
    }> = []

    for (const returnItem of return_.items) {
      const departureItem = departure.items.find(
        (departureCandidate) =>
          inspectionItemsMatch(departureCandidate, returnItem)
      )
      if (departureItem && departureItem.condition !== returnItem.condition) {
        changes.push({
          productName: formatInspectionItemName(returnItem),
          departureCondition: departureItem.condition,
          returnCondition: returnItem.condition,
        })
      }
    }

    return changes
  }

  const conditionChanges = getConditionChanges()
  const hasChanges = conditionChanges.length > 0 || return_?.hasDamage

  const renderInspectionCard = (
    inspection: InspectionData | null,
    type: 'departure' | 'return',
    layout: InspectionLayout
  ) => {
    if (!inspection) {
      return (
        <Card className="h-full">
          <CardContent className="flex flex-col items-center justify-center h-64 text-center">
            <FileText className="h-12 w-12 text-muted-foreground/30 mb-xl" />
            <p className="text-body-m text-muted-foreground">
              {type === 'departure'
                ? t('comparison.noDepartureInspection')
                : t('comparison.noReturnInspection')}
            </p>
          </CardContent>
        </Card>
      )
    }

    return (
      <Card className="h-full">
        <CardHeader className="pb-l">
          <div className="flex items-center justify-between">
            <CardTitle className="text-body-l">
              {type === 'departure' ? t('comparison.departure') : t('comparison.return')}
            </CardTitle>
            <Badge
              variant={
                inspection.hasDamage
                  ? 'failed'
                  : inspection.status === 'signed'
                    ? 'success'
                    : 'expired'
              }
            >
              {inspection.hasDamage
                ? t('wizard.damageDetected')
                : t(`status.${inspection.status}`)}
            </Badge>
          </div>
          <p className="text-body-s text-muted-foreground">
            {formatStoreDate(
              new Date(inspection.createdAt),
              timezone,
              'DATE_AT_TIME',
              formatLocale,
            )}
          </p>
        </CardHeader>
        <CardContent className="space-y-xl">
          {inspection.items.map((item) => {
            const matchingDepartureItem = departure?.items.find(
              (departureItem) => inspectionItemsMatch(departureItem, item)
            )
            const hasConditionChange =
              type === 'return' &&
              departure &&
              matchingDepartureItem?.condition !== item.condition

            return (
              <div
                key={item.id}
                className={cn(
                  'p-l corner-m edge-s',
                  hasConditionChange && 'border-warning/30 bg-warning/10'
                )}
              >
                <div className="flex items-center justify-between mb-m">
                  <span className="font-medium text-body-m">{formatInspectionItemName(item)}</span>
                  <Badge variant={CONDITION_VARIANTS[item.condition]}>
                    {t(`conditions.${item.condition}`)}
                  </Badge>
                </div>

                {hasConditionChange && (
                  <div className="flex items-center gap-xs text-body-s text-warning-ink mb-m">
                    <AlertTriangle className="h-3 w-3" />
                    {t('comparison.conditionChanged')}
                  </div>
                )}

                {item.notes && (
                  <p className="text-body-s text-muted-foreground mb-m">{item.notes}</p>
                )}

                {item.photos.length > 0 && (
                  <div className="grid grid-cols-4 gap-s">
                    {item.photos.map((photo, photoIndex) => (
                      <button
                        key={photo.id}
                        data-demo-photo={`${type}-${photo.id}`}
                        type="button"
                        ref={(node) => {
                          const key = `${layout}:${type}:${photo.id}`
                          if (node) thumbnailsRef.current.set(key, node)
                          else thumbnailsRef.current.delete(key)
                        }}
                        onClick={() => {
                          setViewer({
                            photos: item.photos,
                            index: photoIndex,
                            sourcePrefix: `${layout}:${type}`,
                          })
                          setIsViewerOpen(true)
                        }}
                        className="aspect-square corner-s overflow-hidden edge-s hover:ring-2 hover:ring-primary transition-all"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={photo.thumbnailUrl || photo.url}
                          alt=""
                          onLoad={
                            photo.thumbnailUrl
                              ? undefined
                              : (event) => rememberAspectRatio(photo.url, event.currentTarget)
                          }
                          className="h-full w-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                )}

                {item.photos.length === 0 && (
                  <div className="flex items-center gap-xs text-body-s text-muted-foreground">
                    <ImageIcon className="h-3 w-3" />
                    {t('comparison.noPhotos')}
                  </div>
                )}
              </div>
            )
          })}

          {inspection.notes && (
            <div className="p-l corner-m bg-muted">
              <p className="text-body-s font-medium mb-xs">{t('wizard.globalNotes')}</p>
              <p className="text-body-s text-muted-foreground">{inspection.notes}</p>
            </div>
          )}

          {inspection.hasSignature && (
            <div className="flex items-center gap-m text-body-s text-success">
              <CheckCircle className="h-3.5 w-3.5" />
              {t('wizard.signatureComplete')}
            </div>
          )}
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="space-y-xxl">
      {/* Header */}
      <PageHeader className="flex-nowrap justify-start gap-xl">
        <Button variant="ghost" size="icon" className="shrink-0" disabled={readOnly} render={readOnly ? undefined : <Link href={`/dashboard/reservations/${reservationId}`} />}>
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <PageHeaderContent>
          <PageHeaderTitle>{t('comparison.title')}</PageHeaderTitle>
          <PageHeaderDescription>
            {t('wizard.reservation')} #{reservationNumber} • {customerName}
          </PageHeaderDescription>
        </PageHeaderContent>
      </PageHeader>

      {/* Changes Summary */}
      {hasChanges && (
        <Card className="border-warning/30 bg-warning/10">
          <CardContent className="p-xl">
            <div className="flex items-center gap-m">
              <AlertTriangle className="h-4 w-4 text-warning-ink" />
              <span className="font-medium text-warning-ink">
                {t('comparison.changes')}
              </span>
            </div>
            {conditionChanges.length > 0 && (
              <ul className="mt-m space-y-xs">
                {conditionChanges.map((change, i) => (
                  <li key={i} className="text-body-m text-warning-ink">
                    {change.productName}: {t(`conditions.${change.departureCondition}`)} → {t(`conditions.${change.returnCondition}`)}
                  </li>
                ))}
              </ul>
            )}
            {return_?.hasDamage && (
              <p className="mt-m text-body-m text-destructive">
                {t('wizard.damageDetected')}
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {/* Desktop: Side by Side */}
      <div data-demo-target="inspection-comparison-desktop" className="hidden md:grid md:grid-cols-2 gap-xxl">
        {renderInspectionCard(departure, 'departure', 'desktop')}
        {renderInspectionCard(return_, 'return', 'desktop')}
      </div>

      {/* Mobile: Tabs */}
      <div className="md:hidden space-y-xl">
        <SegmentedControl
          fullWidth
          aria-label={t('comparison.title')}
          value={activeTab}
          onValueChange={(value) => setActiveTab(value as typeof activeTab)}
        >
          {/* Phones and tablets only: a 44px target on a touch screen, as the old tabs. */}
          <SegmentedControlItem value="departure" className="pointer-coarse:h-11">
            {t('comparison.departure')}
          </SegmentedControlItem>
          <SegmentedControlItem value="return" className="pointer-coarse:h-11">
            {t('comparison.return')}
          </SegmentedControlItem>
        </SegmentedControl>

        {/* Swipe hint */}
        <div className="flex items-center justify-center gap-m text-body-s text-muted-foreground">
          <ChevronLeft className="h-3 w-3" />
          {t('comparison.swipeHint')}
          <ChevronRight className="h-3 w-3" />
        </div>

        {activeTab === 'departure' && renderInspectionCard(departure, 'departure', 'mobile')}
        {activeTab === 'return' && renderInspectionCard(return_, 'return', 'mobile')}
      </div>

      {/* Photo viewer */}
      {viewer && (
        <MediaLightbox
          items={viewer.photos}
          initialIndex={viewer.index}
          open={isViewerOpen}
          getItemKey={(photo) => photo.id}
          getAspectRatio={getViewerAspectRatio}
          resolveSource={resolveViewerSource}
          onOpenChange={(next) => {
            if (!next) setIsViewerOpen(false)
          }}
          onClosed={() => setViewer(null)}
          labels={{
            dialog: t('wizard.photoPreview'),
            close: tCommon('close'),
            previous: tCommon('previous'),
            next: tCommon('next'),
          }}
          renderItem={({ item }) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={item.url}
              alt=""
              draggable={false}
              onLoad={(event) => rememberAspectRatio(item.url, event.currentTarget)}
              className="h-full w-full object-contain"
            />
          )}
          renderToolbar={({ item }) =>
            item.caption ? (
              <p className="corner-m bg-background px-xl py-m text-body-m text-muted-foreground">
                {item.caption}
              </p>
            ) : null
          }
        />
      )}
    </div>
  )
}
