'use client'

import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { ClipboardCheck, ArrowRight, Camera, Download, MoreVertical } from 'lucide-react'
import { cn } from '@louez/utils'
import { Button } from '@louez/ui'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@louez/ui'
import { Badge } from '@louez/ui'
import {
  ClockSolidIcon,
  FailedSolidIcon,
  SubmittedSolidIcon,
  SuccessSolidIcon,
} from "@louez/ui/icons";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@louez/ui'
import type { InspectionStatus, InspectionType } from '@louez/types'

interface InspectionData {
  id: string
  type: InspectionType
  status: InspectionStatus
  hasDamage: boolean
  itemCount: number
  photoCount: number
  createdAt: Date
  signedAt?: Date | null
}

interface InspectionStatusCardProps {
  reservationId: string
  reservationStatus: string
  departureInspection?: InspectionData | null
  returnInspection?: InspectionData | null
  inspectionEnabled: boolean
  inspectionMode: 'optional' | 'recommended' | 'required'
  className?: string
}

/** Where a slot stands: its status, read with damage. */
type SlotState = 'notStarted' | 'draft' | 'damaged' | 'completed' | 'signed' | 'unknown'

function getSlotState(status: InspectionStatus | null, hasDamage?: boolean): SlotState {
  if (!status) {
    return 'notStarted'
  }

  switch (status) {
    case 'draft':
      return 'draft'
    case 'completed':
      return hasDamage ? 'damaged' : 'completed'
    case 'signed':
      return hasDamage ? 'damaged' : 'signed'
    default:
      return 'unknown'
  }
}

const SLOT_ICONS: Record<SlotState, typeof ClockSolidIcon> = {
  notStarted: ClockSolidIcon,
  draft: ClockSolidIcon,
  damaged: FailedSolidIcon,
  completed: SuccessSolidIcon,
  signed: SubmittedSolidIcon,
  unknown: FailedSolidIcon,
}

const SLOT_BADGE_VARIANTS: Record<SlotState, 'expired' | 'pending' | 'failed' | 'success'> = {
  notStarted: 'expired',
  draft: 'pending',
  damaged: 'failed',
  completed: 'success',
  signed: 'success',
  unknown: 'expired',
}

const SLOT_CLASSES: Record<SlotState, { icon: string; background: string }> = {
  notStarted: { icon: 'text-muted-foreground', background: 'bg-muted' },
  draft: { icon: 'text-warning-ink', background: 'bg-warning/10' },
  damaged: { icon: 'text-destructive', background: 'bg-destructive/10' },
  completed: { icon: 'text-success', background: 'bg-success/10' },
  signed: { icon: 'text-success', background: 'bg-success/10' },
  unknown: { icon: 'text-muted-foreground', background: 'bg-muted' },
}

function InspectionSlot({
  type,
  inspection,
  reservationId,
  reservationStatus,
  canStart,
}: {
  type: InspectionType
  inspection?: InspectionData | null
  reservationId: string
  reservationStatus: string
  canStart: boolean
}) {
  const t = useTranslations('dashboard.settings.inspection')

  const status = inspection?.status || null
  const state = getSlotState(status, inspection?.hasDamage)
  const Icon = SLOT_ICONS[state]

  const showStartButton =
    canStart &&
    !inspection &&
    ((type === 'departure' && reservationStatus === 'confirmed') ||
      (type === 'return' && reservationStatus === 'ongoing'))

  const showViewButton = !!inspection

  return (
    <div
      className={cn(
        'flex items-center justify-between corner-l p-xl',
        inspection ? SLOT_CLASSES[state].background : 'bg-muted'
      )}
    >
      <div className="flex items-center gap-l">
        <div
          className={cn(
            'bg-card flex h-10 w-10 items-center justify-center corner-full'
          )}
        >
          <Icon
            className={cn(
              'h-5 w-5',
              inspection ? SLOT_CLASSES[state].icon : 'text-muted-foreground'
            )}
          />
        </div>
        <div>
          <p className="font-medium">{t(`types.${type}`)}</p>
          <div className="flex items-center gap-m text-body-m text-muted-foreground">
            {inspection ? (
              <>
                <Badge variant={SLOT_BADGE_VARIANTS[state]} className="text-body-s">
                  {t(`status.${inspection.status}`)}
                </Badge>
                {inspection.photoCount > 0 && (
                  <span className="flex items-center gap-xs">
                    <Camera className="h-3 w-3" />
                    {inspection.photoCount}
                  </span>
                )}
              </>
            ) : (
              <span>{t('status.notStarted')}</span>
            )}
          </div>
        </div>
      </div>

      {showStartButton && (
        <Button render={<Link href={`/dashboard/reservations/${reservationId}/inspection/${type}`} />}>
            {t('card.start')}
            <ArrowRight className="ml-m h-4 w-4" />
        </Button>
      )}

      {showViewButton && (
        <div className="flex items-center gap-xs">
          <Button variant="outline" render={<Link href={`/dashboard/reservations/${reservationId}/inspection/${type}`} />}>
              {t('card.view')}
          </Button>
          {(inspection?.status === 'completed' || inspection?.status === 'signed') && (
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="ghost" size="icon" className="h-8 w-8" />}>
                  <MoreVertical className="h-4 w-4" />
                  <span className="sr-only">{t('card.moreActions')}</span>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem render={<a href={`/api/inspections/${inspection.id}/report`} download className="flex items-center" />}>
                    <Download className="mr-m h-4 w-4" />
                    {t('card.downloadPdf')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      )}
    </div>
  )
}

export function InspectionStatusCard({
  reservationId,
  reservationStatus,
  departureInspection,
  returnInspection,
  inspectionEnabled,
  inspectionMode,
  className,
}: InspectionStatusCardProps) {
  const t = useTranslations('dashboard.settings.inspection')

  // Don't show if inspections are disabled
  if (!inspectionEnabled) {
    return null
  }

  // Determine if we should show the card based on status
  const showCard =
    ['confirmed', 'ongoing', 'completed'].includes(reservationStatus) ||
    departureInspection ||
    returnInspection

  if (!showCard) {
    return null
  }

  const hasAnyInspection = departureInspection || returnInspection
  const hasBothInspections = departureInspection && returnInspection
  const showCompareButton =
    hasBothInspections &&
    departureInspection.status !== 'draft' &&
    returnInspection.status !== 'draft'

  return (
    <Card className={className}>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-m">
            <ClipboardCheck className="h-5 w-5 text-primary" />
            <CardTitle className="text-body-l">{t('card.title')}</CardTitle>
          </div>
          {inspectionMode !== 'optional' && (
            <Badge variant="secondary" className="text-body-s">
              {t(`mode${inspectionMode.charAt(0).toUpperCase() + inspectionMode.slice(1)}`)}
            </Badge>
          )}
        </div>
        {!hasAnyInspection && (
          <CardDescription>
            {reservationStatus === 'confirmed'
              ? t('card.availableAtDeparture')
              : t('description')}
          </CardDescription>
        )}
      </CardHeader>

      <CardContent className="space-y-l">
        <InspectionSlot
          type="departure"
          inspection={departureInspection}
          reservationId={reservationId}
          reservationStatus={reservationStatus}
          canStart={inspectionEnabled}
        />

        <InspectionSlot
          type="return"
          inspection={returnInspection}
          reservationId={reservationId}
          reservationStatus={reservationStatus}
          canStart={inspectionEnabled}
        />

        {showCompareButton && (
          <Button variant="outline" className="w-full" render={<Link href={`/dashboard/reservations/${reservationId}/inspection/compare`} />}>
              {t('card.compare')}
          </Button>
        )}
      </CardContent>
    </Card>
  )
}
