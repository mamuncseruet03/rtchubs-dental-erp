'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Heart, Loader2, Pencil, ShieldCheck } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import type { Patient } from './types'

type History = NonNullable<Patient['medicalHistory']>

const ALLERGIES = [
  ['drug', 'drugAllergies'],
  ['food', 'foodAllergies'],
  ['material', 'materialAllergies'],
] as const
/** A condition's name, its field, and the field for what kind it is. */
const CONDITIONS = [
  ['diabetes', 'hasDiabetes', 'diabetesType'],
  ['hypertension', 'hasHypertension', null],
  ['heartDisease', 'hasHeartDisease', 'heartCondition'],
  ['bleedingDisorder', 'hasBleedingDisorder', null],
  ['asthma', 'hasAsthma', null],
  ['thyroid', 'hasThyroid', 'thyroidType'],
  ['hepatitis', 'hasHepatitis', 'hepatitisType'],
  ['hiv', 'hasHiv', null],
  ['epilepsy', 'hasEpilepsy', null],
  ['pregnant', 'isPregnant', null],
] as const

interface MedicalHistoryCardProps {
  patient: Pick<Patient, 'medicalHistory'> & { id?: string }
  /** Offers to edit it, and is called once it is saved. */
  onSaved?: () => Promise<void> | void
  /** Allergies, conditions and medicines side by side. */
  wide?: boolean
}

/** Allergies, conditions and medicines (the patients list links here). */
export function MedicalHistoryCard({ patient, onSaved, wide }: MedicalHistoryCardProps) {
  const t = useTranslations('patients.detail')
  const tMedical = useTranslations('record.medical')
  const [editing, setEditing] = useState(false)
  const history = patient.medicalHistory
  const allergies = ALLERGIES.filter(([, field]) => history?.[field]?.trim())
  const conditions = CONDITIONS.filter(([, field]) => history?.[field])
  const hasAllergies = !!history?.hasAllergies || allergies.length > 0
  const other = history?.otherConditions?.trim()
  const medicines = history?.currentMedications?.trim()
  const isEmpty = !history || (!hasAllergies && conditions.length === 0 && !other && !medicines)

  return (
    <Card id="medical-history" className="scroll-mt-4">
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="flex items-center gap-2">
          <Heart className="h-4 w-4" />
          {t('medicalHistory')}
        </CardTitle>
        {onSaved && patient.id && (
          <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>
            <Pencil className="mr-2 h-4 w-4" />
            {tMedical('edit')}
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        {isEmpty ? (
          <p className="text-muted-foreground">{t('noMedicalHistory')}</p>
        ) : (
          <>
            {hasAllergies ? (
              <div>
                <p className="text-sm text-muted-foreground">{t('allergies')}</p>
                <div className="mt-1 flex flex-wrap gap-1">
                  {allergies.length > 0 ? (
                    allergies.map(([kind, field]) => (
                      <Badge key={kind} variant="destructive">
                        {t(`allergyKind.${kind}`)}: {history?.[field]}
                      </Badge>
                    ))
                  ) : (
                    <Badge variant="destructive">{t('allergiesNoted')}</Badge>
                  )}
                </div>
              </div>
            ) : (
              <p className="flex items-center gap-2 rounded-md border-l-4 border-green-600 bg-green-50 p-3 text-sm dark:bg-green-950">
                <ShieldCheck className="h-4 w-4" />
                {tMedical('noAllergies')}
              </p>
            )}
            <div className={cn('gap-4', wide ? 'grid md:grid-cols-2' : 'space-y-3')}>
              <div>
                <p className="text-sm text-muted-foreground">{t('chronicConditions')}</p>
                <div className="mt-1 flex flex-wrap gap-1">
                  {conditions.map(([condition, , detail]) => (
                    <Badge key={condition} variant="secondary">
                      {t(`condition.${condition}`)}
                      {detail && history?.[detail] ? ` (${history[detail]})` : ''}
                    </Badge>
                  ))}
                </div>
                {other && <p className="mt-1 text-sm whitespace-pre-wrap">{other}</p>}
                {conditions.length === 0 && !other && <p className="text-sm">{tMedical('none')}</p>}
              </div>
              <div>
                <p className="text-sm text-muted-foreground">{t('currentMedications')}</p>
                <p className="text-sm whitespace-pre-wrap">{medicines || tMedical('none')}</p>
              </div>
            </div>
          </>
        )}
      </CardContent>
      {editing && onSaved && patient.id && (
        <MedicalHistoryForm
          patientId={patient.id}
          history={history ?? null}
          onClose={() => setEditing(false)}
          onSaved={async () => {
            await onSaved()
            setEditing(false)
          }}
        />
      )}
    </Card>
  )
}

const FLAGS = ['hasAllergies', ...CONDITIONS.map(([, field]) => field)] as const
const TEXTS = [
  'drugAllergies',
  'foodAllergies',
  'materialAllergies',
  'diabetesType',
  'heartCondition',
  'thyroidType',
  'hepatitisType',
  'otherConditions',
  'currentMedications',
  'additionalNotes',
] as const

interface FormProps {
  patientId: string
  history: History | null
  onClose: () => void
  onSaved: () => Promise<void> | void
}

function MedicalHistoryForm({ patientId, history, onClose, onSaved }: FormProps) {
  const t = useTranslations('patients.detail')
  const tMedical = useTranslations('record.medical')
  const [flags, setFlags] = useState(
    () =>
      Object.fromEntries(FLAGS.map((f) => [f, !!history?.[f]])) as Record<
        (typeof FLAGS)[number],
        boolean
      >
  )
  const [texts, setTexts] = useState(
    () =>
      Object.fromEntries(TEXTS.map((f) => [f, history?.[f] ?? ''])) as Record<
        (typeof TEXTS)[number],
        string
      >
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError('')
    const written = Object.fromEntries(TEXTS.map((f) => [f, texts[f].trim() || null]))
    const res = await fetch(`/api/patients/${patientId}/medical-history`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...flags,
        ...written,
        hasAllergies: flags.hasAllergies || ALLERGIES.some(([, field]) => written[field]),
      }),
    }).catch(() => null)
    if (res?.ok) await onSaved()
    else setError((await res?.json().catch(() => null))?.error || tMedical('failed'))
    setSaving(false)
  }

  const text = (field: (typeof TEXTS)[number], label: string, long?: boolean) => {
    const props = {
      id: `history-${field}`,
      value: texts[field],
      maxLength: long || field === 'drugAllergies' ? 5000 : 190,
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
        setTexts({ ...texts, [field]: e.target.value }),
    }
    return (
      <div key={field} className="space-y-1">
        <Label htmlFor={props.id}>{label}</Label>
        {long ? <Textarea rows={2} {...props} /> : <Input {...props} />}
      </div>
    )
  }
  const flag = (field: (typeof FLAGS)[number], label: string) => (
    <label className="flex items-center gap-2 text-sm">
      <input
        type="checkbox"
        className="h-4 w-4"
        checked={flags[field]}
        onChange={(e) => setFlags({ ...flags, [field]: e.target.checked })}
      />
      {label}
    </label>
  )

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t('medicalHistory')}</DialogTitle>
          <DialogDescription>{tMedical('formDesc')}</DialogDescription>
        </DialogHeader>
        <form id="history-form" className="space-y-6" onSubmit={save}>
          <fieldset className="space-y-3">
            <legend className="mb-2 font-medium">{t('allergies')}</legend>
            {flag('hasAllergies', tMedical('hasAllergies'))}
            <div className="grid gap-3 sm:grid-cols-3">
              {ALLERGIES.map(([kind, field]) => text(field, t(`allergyKind.${kind}`)))}
            </div>
          </fieldset>
          <fieldset className="space-y-3">
            <legend className="mb-2 font-medium">{t('chronicConditions')}</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {CONDITIONS.map(([condition, field, detail]) => (
                <div key={condition} className="space-y-2">
                  {flag(field, t(`condition.${condition}`))}
                  {detail && flags[field] && (
                    <Input
                      aria-label={tMedical('kindOf', { condition: t(`condition.${condition}`) })}
                      placeholder={tMedical('kind')}
                      maxLength={190}
                      value={texts[detail]}
                      onChange={(e) => setTexts({ ...texts, [detail]: e.target.value })}
                    />
                  )}
                </div>
              ))}
            </div>
            {text('otherConditions', tMedical('other'), true)}
          </fieldset>
          {text('currentMedications', t('currentMedications'), true)}
          {text('additionalNotes', tMedical('notes'), true)}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {tMedical('cancel')}
          </Button>
          <Button type="submit" form="history-form" disabled={saving}>
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {tMedical('save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
