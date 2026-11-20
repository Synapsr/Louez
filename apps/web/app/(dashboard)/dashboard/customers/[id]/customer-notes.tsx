'use client'

import { useState, useTransition } from 'react'
import { Pencil, Save, X } from 'lucide-react'
import { useTranslations } from 'next-intl'

import { Button, Textarea, toastManager } from '@louez/ui'

import { getErrorMessageKey } from '@/lib/utils/util.error-message'

import { updateCustomerNotes } from '../actions'

interface CustomerNotesProps {
  customerId: string
  initialNotes: string
  readOnly?: boolean
}

export const CustomerNotes = ({ customerId, initialNotes, readOnly = false }: CustomerNotesProps) => {
  const t = useTranslations('dashboard.customers')
  const tErrors = useTranslations('errors')
  const [isEditing, setIsEditing] = useState(false)
  const [notes, setNotes] = useState(initialNotes)
  const [isPending, startTransition] = useTransition()

  const handleSave = () => {
    if (readOnly) return
    startTransition(async () => {
      const result = await updateCustomerNotes(customerId, notes)
      if (result.error) {
        const key = getErrorMessageKey(result.error, 'updateNotesError')
        toastManager.add({
          title: tErrors.has(key) ? tErrors(key) : tErrors('updateNotesError'),
          type: 'error',
        })
      } else {
        setIsEditing(false)
        toastManager.add({ title: t('detail.sectionSaved'), type: 'success' })
      }
    })
  }

  const handleCancel = () => {
    setNotes(initialNotes)
    setIsEditing(false)
  }

  if (isEditing) {
    return (
      <div className="space-y-4">
        <Textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder={t('notes.placeholder')}
          rows={4}
        />
        <div className="flex gap-2">
          <Button onClick={handleSave} disabled={isPending} className="max-sm:h-11">
            <Save className="mr-2 h-4 w-4" />
            {isPending ? t('notes.saving') : t('notes.save')}
          </Button>
          <Button variant="outline" onClick={handleCancel} className="max-sm:h-11">
            <X className="mr-2 h-4 w-4" />
            {t('notes.cancel')}
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div>
      {notes ? (
        <p className="whitespace-pre-wrap text-sm">{notes}</p>
      ) : (
        <p className="text-sm text-muted-foreground">{t('notes.empty')}</p>
      )}
      <Button
        variant="outline"
        className="mt-4 max-sm:h-11"
        onClick={() => setIsEditing(true)}
        disabled={readOnly}
      >
        <Pencil className="mr-2 h-4 w-4" />
        {notes ? t('notes.edit') : t('notes.add')}
      </Button>
    </div>
  )
}
