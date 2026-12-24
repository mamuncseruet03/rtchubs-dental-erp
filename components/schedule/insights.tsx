'use client'

import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { formatTime } from '@/lib/appointment-utils'
import { addDays, isDate, toDateKey, toTime } from '@/lib/schedule'

interface Row {
  id: string
  name: string
  bookedMinutes: number
  openMinutes: number
  rate: number | null
}

interface Report {
  totals: { appointments: number; completed: number; cancelled: number; noShow: number }
  doctors: Row[]
  chairs: Row[]
  withoutChair: number
  hours: { hour: number; count: number }[]
}

/** How full the schedule is, by doctor, chair and hour. */
export function Insights() {
  const t = useTranslations('schedule.insights')
  const [range, setRange] = useState(() => {
    const today = toDateKey(new Date())
    return { from: addDays(today, -29), to: today }
  })
  const [report, setReport] = useState<Report | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!isDate(range.from) || !isDate(range.to)) return
    const controller = new AbortController()
    const load = async () => {
      setError('')
      try {
        const res = await fetch(`/api/schedule/analytics?from=${range.from}&to=${range.to}`, {
          signal: controller.signal,
        })
        const body = await res.json()
        if (!res.ok) throw new Error(body.error)
        setReport(body)
      } catch (err) {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : '')
      }
    }
    load()
    return () => controller.abort()
  }, [range])

  const hours = (minutes: number) => Math.round((minutes / 60) * 10) / 10
  const bars = (title: string, rows: Row[], note?: string) => (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {rows.map((r) => (
          <div key={r.id}>
            <div className="flex justify-between gap-3 text-sm">
              <span className="truncate">{r.name}</span>
              <span className="shrink-0 text-muted-foreground">
                {r.rate === null
                  ? t('noHours')
                  : t('usage', {
                      rate: r.rate,
                      booked: hours(r.bookedMinutes),
                      open: hours(r.openMinutes),
                    })}
              </span>
            </div>
            <div className="mt-1 h-2 rounded-full bg-muted">
              <div
                className="h-2 rounded-full bg-primary"
                style={{ width: `${Math.min(100, r.rate ?? 0)}%` }}
              />
            </div>
          </div>
        ))}
        {note && <p className="text-xs text-muted-foreground">{note}</p>}
      </CardContent>
    </Card>
  )
  const busiest = Math.max(1, ...(report?.hours.map((h) => h.count) ?? []))

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        {(['from', 'to'] as const).map((key) => (
          <div key={key}>
            <Label htmlFor={`insights-${key}`}>{t(key)}</Label>
            <Input
              id={`insights-${key}`}
              type="date"
              className="w-44"
              value={range[key]}
              onChange={(e) => setRange({ ...range, [key]: e.target.value })}
            />
          </div>
        ))}
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      {!report ? (
        !error && <Skeleton className="h-72 w-full" />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {(['appointments', 'completed', 'cancelled', 'noShow'] as const).map((key) => (
              <Card key={key}>
                <CardContent className="p-4">
                  <p className="text-sm text-muted-foreground">{t(key)}</p>
                  <p className="text-2xl font-bold">{report.totals[key]}</p>
                </CardContent>
              </Card>
            ))}
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            {bars(t('doctors'), report.doctors)}
            {bars(
              t('chairs'),
              report.chairs,
              report.withoutChair > 0
                ? t('withoutChair', { count: report.withoutChair })
                : undefined
            )}
          </div>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t('busiest')}</CardTitle>
            </CardHeader>
            <CardContent>
              {report.hours.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t('nothing')}</p>
              ) : (
                <div className="space-y-1">
                  {report.hours.map((h) => (
                    <div key={h.hour} className="flex items-center gap-3 text-sm">
                      <span className="w-20 shrink-0 text-muted-foreground">
                        {formatTime(toTime(h.hour * 60))}
                      </span>
                      <div className="h-3 flex-1">
                        <div
                          className="h-3 rounded-r bg-primary"
                          style={{ width: `${(h.count / busiest) * 100}%` }}
                        />
                      </div>
                      <span className="w-8 text-right">{h.count}</span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  )
}
