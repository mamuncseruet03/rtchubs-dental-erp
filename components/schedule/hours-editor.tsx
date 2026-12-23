'use client'

import { useCallback, useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Loader2, Plus, X } from 'lucide-react'
import { useClinicFormatters } from '@/components/i18n/clinic-locale-provider'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { useToast } from '@/hooks/use-toast'
import type { Shift, WeeklyShift } from '@/lib/schedule'

/** One day's shifts: start and end times that can be added and removed. */
export function ShiftInputs({
  label,
  shifts,
  disabled,
  onChange,
}: {
  label: string
  shifts: Shift[]
  disabled?: boolean
  onChange: (shifts: Shift[]) => void
}) {
  const t = useTranslations('schedule.settings')
  const add = () => {
    const last = shifts[shifts.length - 1]
    onChange([
      ...shifts,
      last && last.endTime < '17:00'
        ? { startTime: last.endTime, endTime: '18:00' }
        : last
          ? { startTime: last.endTime, endTime: '23:00' }
          : { startTime: '09:00', endTime: '17:00' },
    ])
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      {shifts.length === 0 && (
        <span className="text-sm text-muted-foreground">{t('closedDay')}</span>
      )}
      {shifts.map((s, i) => (
        <span key={i} className="flex items-center gap-1">
          {(['startTime', 'endTime'] as const).map((key) => (
            <Input
              key={key}
              type="time"
              required
              className="h-9 w-32"
              disabled={disabled}
              aria-label={`${label} ${i + 1} ${t(key)}`}
              value={s[key]}
              onChange={(e) =>
                onChange(shifts.map((x, j) => (j === i ? { ...x, [key]: e.target.value } : x)))
              }
            />
          ))}
          {!disabled && (
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="h-8 w-8"
              aria-label={t('removeShift', { day: label })}
              onClick={() => onChange(shifts.filter((_, j) => j !== i))}
            >
              <X className="h-4 w-4" />
            </Button>
          )}
        </span>
      ))}
      {!disabled && shifts.length < 6 && (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          aria-label={t('addShiftOn', { day: label })}
          onClick={add}
        >
          <Plus className="mr-1 h-4 w-4" />
          {t('addShift')}
        </Button>
      )}
    </div>
  )
}

/** The weekly hours of the clinic (`staffId` null) or of one doctor. */
export function HoursEditor({ staffId, canEdit }: { staffId: string | null; canEdit: boolean }) {
  const t = useTranslations('schedule.settings')
  const fmt = useClinicFormatters()
  const { toast } = useToast()
  const [shifts, setShifts] = useState<WeeklyShift[] | null>(null)
  const [inherited, setInherited] = useState(false)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/schedule/hours${staffId ? `?staffId=${staffId}` : ''}`)
      const body = await res.json()
      if (!res.ok) throw new Error(body.error)
      setShifts(body.shifts)
      setInherited(body.inherited)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('failed'))
    }
  }, [staffId, t])

  useEffect(() => {
    load()
  }, [load])

  const save = async (next: WeeklyShift[]) => {
    setSaving(true)
    setError('')
    try {
      const res = await fetch('/api/schedule/hours', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ staffId, shifts: next }),
      })
      const body = await res.json()
      if (!res.ok) throw new Error(body.error)
      toast({ title: t('hoursSaved') })
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : t('failed'))
    } finally {
      setSaving(false)
    }
  }

  const firstWeekday = fmt.locale.startsWith('de') ? 1 : 0
  const days = [0, 1, 2, 3, 4, 5, 6].map((i) => (i + firstWeekday) % 7)
  // 4 January 2026 is a Sunday.
  const dayName = (d: number) =>
    new Intl.DateTimeFormat(fmt.locale, { weekday: 'long', timeZone: 'UTC' }).format(
      new Date(Date.UTC(2026, 0, 4 + d))
    )

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">{t(staffId ? 'doctorHours' : 'clinicHours')}</CardTitle>
        <CardDescription>
          {staffId ? t(inherited ? 'followsClinic' : 'ownHours') : t('clinicHoursDesc')}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {!shifts ? (
          !error && <Skeleton className="h-64 w-full" />
        ) : (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault()
              save(shifts)
            }}
          >
            {days.map((d) => (
              <div key={d} className="flex flex-col gap-1 border-b pb-3 sm:flex-row sm:gap-4">
                <span className="w-28 shrink-0 pt-1.5 text-sm font-medium">{dayName(d)}</span>
                <ShiftInputs
                  label={dayName(d)}
                  disabled={!canEdit || saving}
                  shifts={shifts.filter((s) => s.dayOfWeek === d)}
                  onChange={(next) =>
                    setShifts([
                      ...shifts.filter((s) => s.dayOfWeek !== d),
                      ...next.map(({ startTime, endTime }) => ({
                        dayOfWeek: d,
                        startTime,
                        endTime,
                      })),
                    ])
                  }
                />
              </div>
            ))}
            {canEdit && (
              <div className="flex flex-wrap gap-2">
                <Button type="submit" disabled={saving}>
                  {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  {t('saveHours')}
                </Button>
                {staffId && !inherited && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={saving}
                    onClick={() => save([])}
                  >
                    {t('useClinicHours')}
                  </Button>
                )}
              </div>
            )}
          </form>
        )}
        {error && (
          <p role="alert" className="mt-3 text-sm text-red-700">
            {error}
          </p>
        )}
      </CardContent>
    </Card>
  )
}
