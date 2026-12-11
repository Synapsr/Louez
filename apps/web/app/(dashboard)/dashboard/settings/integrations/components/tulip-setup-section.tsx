'use client'

import { type FormEvent, type ReactNode, useMemo, useState } from 'react'
import { useFormatter, useTranslations } from 'next-intl'

import { Badge, Button, Input } from '@louez/ui'

import { SettingsRow, SettingsSection } from '@/components/dashboard/settings-section'

interface TulipSetupSectionProps {
  connected: boolean
  renterUid: string | null
  connectedAt: string | null
  calendlyUrl: string
  isPending: boolean
  onConnect: (renterUid: string) => Promise<void>
  /** Rows shown under the account once connected (the way to disconnect). */
  children?: ReactNode
}

export function TulipSetupSection({
  connected,
  renterUid,
  connectedAt,
  calendlyUrl,
  isPending,
  onConnect,
  children,
}: TulipSetupSectionProps) {
  const t = useTranslations('dashboard.settings.integrationsPage.assurance.setup')
  const format = useFormatter()
  const [inputRenterUid, setInputRenterUid] = useState('')

  const connectedDateLabel = useMemo(() => {
    if (!connectedAt) return null

    const parsed = new Date(connectedAt)
    if (Number.isNaN(parsed.getTime())) return null

    return format.dateTime(parsed, { dateStyle: 'medium', timeStyle: 'short' })
  }, [connectedAt, format])

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    const sanitized = inputRenterUid.trim()
    if (!sanitized) {
      return
    }

    await onConnect(sanitized)
    setInputRenterUid('')
  }

  return (
    <SettingsSection
      title={t('title')}
      action={
        <Badge variant={connected ? 'success' : 'expired'}>
          {connected ? t('statusConnected') : t('statusNotConnected')}
        </Badge>
      }
    >
      {connected ? (
        <SettingsRow
          layout="stack"
          label={
            renterUid ? (
              <span className="break-all">{t('connectedWith', { renterUid })}</span>
            ) : (
              t('statusConnected')
            )
          }
          description={
            connectedDateLabel ? t('connectedAt', { date: connectedDateLabel }) : undefined
          }
        />
      ) : (
        <>
          {/* The account id and its button side by side once the card is
              wide enough: typing it and validating are one gesture. */}
          <SettingsRow
            layout="stack"
            label={t('apiKeyLabel')}
            description={t('description')}
            htmlFor="tulip-renter-id"
            control={
              <form
                className="flex flex-col gap-m @md/section:flex-row"
                onSubmit={handleSubmit}
              >
                <Input
                  id="tulip-renter-id"
                  type="text"
                  className="min-w-0 flex-1"
                  placeholder={t('apiKeyPlaceholder')}
                  value={inputRenterUid}
                  onChange={(event) => setInputRenterUid(event.target.value)}
                  disabled={isPending}
                />
                <Button
                  type="submit"
                  className="w-full shrink-0 @md/section:w-auto"
                  disabled={isPending || inputRenterUid.trim().length === 0}
                >
                  {isPending ? t('validatingButton') : t('validateButton')}
                </Button>
              </form>
            }
          />

          <SettingsRow
            layout="stack"
            label={t('noAccountLabel')}
            description={t('noAccountDescription')}
          >
            <div>
              <Button
                type="button"
                variant="outline"
                className="w-full sm:w-auto"
                render={<a href={calendlyUrl} target="_blank" rel="noreferrer" />}
              >
                {t('bookAppointmentButton')}
              </Button>
            </div>
          </SettingsRow>
        </>
      )}

      {children}
    </SettingsSection>
  )
}
