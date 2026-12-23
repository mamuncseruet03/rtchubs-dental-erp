'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Loader2 } from 'lucide-react'
import { selectClass } from '@/components/schedule/types'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'

const RELATIONS = ['PATIENT', 'PARENT', 'GUARDIAN', 'OTHER']

export type Answer =
  | { action: 'accept'; signedBy: string; signedRelation: string }
  | { action: 'reject'; reason?: string }

/** The patient's yes, with a name to it, or their no. */
export function AnswerForm({
  accept,
  patientName,
  total,
  saving,
  onAnswer,
}: {
  accept: boolean
  patientName: string
  total: string
  saving: boolean
  onAnswer: (answer: Answer) => void
}) {
  const t = useTranslations('quotations.sign')
  const [signedBy, setName] = useState(patientName)
  const [signedRelation, setRelation] = useState('PATIENT')
  const [agreed, setAgreed] = useState(false)
  const [reason, setReason] = useState('')
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault()
        onAnswer(
          accept
            ? { action: 'accept', signedBy, signedRelation }
            : { action: 'reject', reason: reason || undefined }
        )
      }}
    >
      {accept ? (
        <>
          <div className="space-y-2">
            <Label htmlFor="sign-name">{t('name')}</Label>
            <Input
              id="sign-name"
              required
              minLength={2}
              maxLength={120}
              value={signedBy}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="sign-relation">{t('relation')}</Label>
            <select
              id="sign-relation"
              className={selectClass}
              value={signedRelation}
              onChange={(e) => setRelation(e.target.value)}
            >
              {RELATIONS.map((key) => (
                <option key={key} value={key}>
                  {t(`relations.${key}`)}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-start gap-2">
            <Checkbox
              id="sign-agree"
              checked={agreed}
              onCheckedChange={(checked) => setAgreed(checked === true)}
            />
            <Label htmlFor="sign-agree" className="leading-snug">
              {t('agree', { total })}
            </Label>
          </div>
        </>
      ) : (
        <div className="space-y-2">
          <Label htmlFor="sign-reason">{t('reason')}</Label>
          <Textarea
            id="sign-reason"
            rows={3}
            maxLength={1000}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>
      )}
      <Button
        type="submit"
        className="w-full"
        variant={accept ? 'default' : 'destructive'}
        disabled={saving || (accept && !agreed)}
      >
        {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        {accept ? t('accept') : t('reject')}
      </Button>
    </form>
  )
}
