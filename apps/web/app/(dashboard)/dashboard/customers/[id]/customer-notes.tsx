'use client'

import { useTranslations } from 'next-intl'

import { ReadingSection } from '../../reservations/[id]/reservation-reading-sections'

interface CustomerNotesProps {
  notes: string
}

/**
 * The notes, read only: for the landing demos. The dashboard edits them in
 * the record's own form (`CustomerRecordEditor`).
 */
export const CustomerNotes = ({ notes }: CustomerNotesProps) => {
  const t = useTranslations('dashboard.customers')
  return (
    <ReadingSection id="customer-note" title={t('notes.title')}>
      {notes ? (
        <p className="whitespace-pre-wrap text-body-m">{notes}</p>
      ) : (
        <p className="text-body-m text-muted-foreground">{t('notes.empty')}</p>
      )}
    </ReadingSection>
  )
}
