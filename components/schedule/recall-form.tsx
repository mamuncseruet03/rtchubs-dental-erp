'use client'

import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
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
import { toDateKey, toUTCDate } from '@/lib/schedule'
import { fullName, selectClass, type ScheduleAppointment } from './types'

type Patient = Pick<ScheduleAppointment['patient'], 'id' | 'patientId' | 'firstName' | 'lastName'>

export const RECALL_REASONS = ['CHECK_UP', 'CLEANING', 'FOLLOW_UP', 'TREATMENT', 'OTHER']
const MONTHS = [1, 3, 6, 12]

/** The same day some months on, or that month's last day. */
function addMonths(date: string, months: number): string {
  const d = toUTCDate(date)
  const day = d.getUTCDate()
  d.setUTCDate(1)
  d.setUTCMonth(d.getUTCMonth() + months + 1, 0)
  d.setUTCDate(Math.min(day, d.getUTCDate()))
  return toDateKey(d)
}

interface RecallFormProps {
  today: string
  patient?: Patient
  reason?: string
  dueDate?: string
  notes?: string
  onClose: () => void
  onSaved: () => void
}

export function RecallForm(props: RecallFormProps) {
  const { today, onClose, onSaved } = props
  const t = useTranslations('schedule.recalls')
  const tForm = useTranslations('schedule.form')
  const [patient, setPatient] = useState(props.patient ?? null)
  const [search, setSearch] = useState('')
  const [results, setResults] = useState<Patient[]>([])
  const [reason, setReason] = useState(props.reason ?? 'CHECK_UP')
  const [dueDate, setDueDate] = useState(props.dueDate ?? addMonths(today, 6))
  const [notes, setNotes] = useState(props.notes ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (patient) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/patients?limit=6&search=${encodeURIComponent(search)}`, {
          signal: controller.signal,
        })
        if (res.ok) setResults((await res.json()).patients)
      } catch {
        // Typed on: the next search replaces this one.
      }
    }, 250)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [search, patient])

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!patient) return setError(t('needPatient'))
    setSaving(true)
    setError('')
    try {
      const res = await fetch('/api/recalls', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ patientId: patient.id, reason, dueDate, notes }),
      })
      if (res.ok) onSaved()
      else setError((await res.json().catch(() => ({}))).error || t('failed'))
    } catch {
      setError(t('failed'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('add')}</DialogTitle>
          <DialogDescription>{t('formDesc')}</DialogDescription>
        </DialogHeader>
        <form id="recall-form" className="space-y-4" onSubmit={save}>
          {patient ? (
            <p className="rounded-md border p-3 font-medium">
              {fullName(patient)}{' '}
              <span className="text-sm font-normal text-muted-foreground">{patient.patientId}</span>
            </p>
          ) : (
            <div>
              <Label htmlFor="recall-patient">{t('patient')}</Label>
              <Input
                id="recall-patient"
                autoFocus
                autoComplete="off"
                placeholder={tForm('searchPatient')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <ul className="mt-1 max-h-44 overflow-y-auto rounded-md border">
                {results.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      className="w-full px-3 py-2 text-left text-sm hover:bg-accent"
                      onClick={() => setPatient(p)}
                    >
                      {fullName(p)} <span className="text-muted-foreground">{p.patientId}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="recall-reason">{t('why')}</Label>
              <select
                id="recall-reason"
                className={selectClass}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              >
                {RECALL_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {t(`reasons.${r}`)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label htmlFor="recall-date">{t('dueDate')}</Label>
              <Input
                id="recall-date"
                type="date"
                required
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {MONTHS.map((months) => (
              <Button
                key={months}
                type="button"
                size="sm"
                variant={dueDate === addMonths(today, months) ? 'default' : 'outline'}
                onClick={() => setDueDate(addMonths(today, months))}
              >
                {t('inMonths', { months })}
              </Button>
            ))}
          </div>
          <div>
            <Label htmlFor="recall-notes">{t('notes')}</Label>
            <Input
              id="recall-notes"
              maxLength={190}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </form>
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose}>
            {t('cancel')}
          </Button>
          <Button type="submit" form="recall-form" disabled={saving}>
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {t('save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
