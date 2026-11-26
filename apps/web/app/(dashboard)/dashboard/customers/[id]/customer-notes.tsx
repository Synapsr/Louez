'use client'

import { useState, useTransition } from 'react'
import { Pencil, Save, X } from 'lucide-react'
import { useTranslations } from 'next-intl'

import { Button, Textarea, toastManager } from '@louez/ui'

import { useLeaveGuard } from '@/hooks/use-leave-guard'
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
  // What the server holds: « Annuler » goes back to the last save, not to the
  // notes as they were when the page opened.
  const [savedNotes, setSavedNotes] = useState(initialNotes)
  const [isPending, startTransition] = useTransition()
  const isDirty = isEditing && notes !== savedNotes
  const { guard, dialog: leaveDialog } = useLeaveGuard(isDirty)

  const handleSave = () => {
    if (readOnly || isPending) return
    const nextNotes = notes
    startTransition(async () => {
      const result = await updateCustomerNotes(customerId, nextNotes)
      if (result.error) {
        const key = getErrorMessageKey(result.error, 'updateNotesError')
        toastManager.add({
          title: tErrors.has(key) ? tErrors(key) : tErrors('updateNotesError'),
          type: 'error',
        })
      } else {
        setSavedNotes(nextNotes)
        setIsEditing(false)
        toastManager.add({ title: t('detail.sectionSaved'), type: 'success' })
      }
    })
  }

  // A typed note is asked about before it is dropped.
  const handleCancel = () =>
    guard(() => {
      setNotes(savedNotes)
      setIsEditing(false)
    })

  if (isEditing) {
    return (
      <div className="space-y-4">
        {leaveDialog}
        <Textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault()
              handleCancel()
            } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
              e.preventDefault()
              handleSave()
            }
          }}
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
