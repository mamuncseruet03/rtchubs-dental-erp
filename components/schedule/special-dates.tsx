'use client'

import { useCallback, useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Loader2, Trash2 } from 'lucide-react'
import { useClinicFormatters } from '@/components/i18n/clinic-locale-provider'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useToast } from '@/hooks/use-toast'
import { toDateKey, type Shift } from '@/lib/schedule'
import { ShiftInputs } from './hours-editor'
import { selectClass } from './types'

interface SpecialDate {
  id: string
  startDate: string
  endDate: string
  kind: 'CLOSED' | 'CUSTOM_HOURS'
  hours: Shift[]
  reason: string | null
}

const EMPTY = {
  startDate: '',
  endDate: '',
  kind: 'CLOSED' as SpecialDate['kind'],
  hours: [{ startTime: '09:00', endTime: '13:00' }] as Shift[],
  reason: '',
}

/** Dates with other hours than usual: closures, time off, special openings. */
export function SpecialDates({ staffId, canEdit }: { staffId: string | null; canEdit: boolean }) {
  const t = useTranslations('schedule.settings')
  const fmt = useClinicFormatters()
  const { toast } = useToast()
  const [dates, setDates] = useState<SpecialDate[]>([])
  const [form, setForm] = useState(EMPTY)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    const query = new URLSearchParams({ from: toDateKey(new Date()) })
    if (staffId) query.set('staffId', staffId)
    try {
      const res = await fetch(`/api/schedule/exceptions?${query}`)
      const body = await res.json()
      if (!res.ok) throw new Error(body.error)
      setDates(body.exceptions)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('failed'))
    }
  }, [staffId, t])

  useEffect(() => {
    load()
  }, [load])

  const add = async () => {
    setSaving(true)
    setError('')
    try {
      const res = await fetch('/api/schedule/exceptions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          endDate: form.endDate || form.startDate,
          hours: form.kind === 'CLOSED' ? [] : form.hours,
          staffId,
        }),
      })
      const body = await res.json()
      if (!res.ok) throw new Error(body.error)
      toast({
        title: t('dateSaved'),
        description: body.affected > 0 ? t('affected', { count: body.affected }) : undefined,
      })
      setForm(EMPTY)
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : t('failed'))
    } finally {
      setSaving(false)
    }
  }

  const remove = async (id: string) => {
    setError('')
    const res = await fetch(`/api/schedule/exceptions/${id}`, { method: 'DELETE' }).catch(
      () => null
    )
    if (!res?.ok) setError((await res?.json().catch(() => null))?.error ?? t('failed'))
    await load()
  }

  const day = (key: string) => fmt.formatDate(`${key}T12:00:00Z`, { timeZone: 'UTC' })

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">{t(staffId ? 'timeOff' : 'specialDates')}</CardTitle>
        <CardDescription>{t(staffId ? 'timeOffDesc' : 'specialDatesDesc')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {dates.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('noDates')}</p>
        ) : (
          <ul className="divide-y rounded-md border">
            {dates.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-3 p-3 text-sm">
                <div>
                  <p className="font-medium">
                    {day(d.startDate)}
                    {d.endDate !== d.startDate && ` – ${day(d.endDate)}`}
                  </p>
                  <p className="text-muted-foreground">
                    {[
                      d.kind === 'CLOSED'
                        ? t(staffId ? 'kindOff' : 'kindClosed')
                        : d.hours.map((h) => `${h.startTime}–${h.endTime}`).join(', '),
                      d.reason,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
                {canEdit && (
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={t('removeDate', { date: day(d.startDate) })}
                    onClick={() => remove(d.id)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {canEdit && (
          <form
            className="space-y-3 rounded-md border p-3"
            onSubmit={(e) => {
              e.preventDefault()
              add()
            }}
          >
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <Label htmlFor="special-from">{t('firstDay')}</Label>
                <Input
                  id="special-from"
                  type="date"
                  required
                  value={form.startDate}
                  onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor="special-to">{t('lastDay')}</Label>
                <Input
                  id="special-to"
                  type="date"
                  min={form.startDate || undefined}
                  value={form.endDate}
                  onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor="special-kind">{t('kind')}</Label>
                <select
                  id="special-kind"
                  className={selectClass}
                  value={form.kind}
                  onChange={(e) =>
                    setForm({ ...form, kind: e.target.value as SpecialDate['kind'] })
                  }
                >
                  <option value="CLOSED">{t(staffId ? 'kindOff' : 'kindClosed')}</option>
                  <option value="CUSTOM_HOURS">{t('kindHours')}</option>
                </select>
              </div>
              <div>
                <Label htmlFor="special-reason">{t('reasonLabel')}</Label>
                <Input
                  id="special-reason"
                  maxLength={190}
                  value={form.reason}
                  onChange={(e) => setForm({ ...form, reason: e.target.value })}
                />
              </div>
            </div>
            {form.kind === 'CUSTOM_HOURS' && (
              <ShiftInputs
                label={t('kindHours')}
                shifts={form.hours}
                onChange={(hours) => setForm({ ...form, hours })}
              />
            )}
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {t('addDate')}
            </Button>
          </form>
        )}
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
      </CardContent>
    </Card>
  )
}
