'use client'

import { useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import { useClinicFormatters } from '@/components/i18n/clinic-locale-provider'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { clinicalAt, type ClinicalData } from '../clinical-types'
import { Odontogram } from '../odontogram'
import { PatientTreatments } from './history'
import type { Patient } from './types'

interface Change {
  id: string
  date: string
  kind: 'found' | 'resolved' | 'planned' | 'performed'
  name: string
  teeth: string | null
}

const startOfDay = (date: string) => new Date(date).setHours(0, 0, 0, 0)

/** The tooth chart as it was on an earlier day, and what changed then. */
export function ChartHistory({ patient, data }: { patient: Patient; data: ClinicalData }) {
  const t = useTranslations('record.history')
  const tChart = useTranslations('clinical.chart')
  const fmt = useClinicFormatters()

  const changes = useMemo<Change[]>(() => {
    const planned = new Set(data.plans.flatMap((p) => p.items.map((i) => i.treatmentId)))
    return [
      ...data.findings.flatMap((f): Change[] => {
        const change = {
          name: tChart(`condition.${f.condition}`),
          teeth: String(f.toothNumber),
        }
        return [
          { ...change, id: `${f.id}-found`, kind: 'found', date: f.diagnosedDate },
          ...(f.resolvedDate
            ? [
                {
                  ...change,
                  id: `${f.id}-resolved`,
                  kind: 'resolved',
                  date: f.resolvedDate,
                } as const,
              ]
            : []),
        ]
      }),
      ...data.plans.flatMap((plan) =>
        plan.items.map((i): Change => ({
          id: i.id,
          kind: 'planned',
          date: plan.createdAt,
          name: i.procedure.name,
          teeth: i.toothNumbers,
        }))
      ),
      ...data.treatments
        .filter((x) => x.status === 'COMPLETED' || !planned.has(x.id))
        .map((x): Change => ({
          id: x.id,
          kind: x.status === 'COMPLETED' ? 'performed' : 'planned',
          date: (x.status === 'COMPLETED' && x.endTime) || x.createdAt,
          name: x.procedure.name,
          teeth: x.toothNumbers,
        })),
    ].sort((a, b) => (a.date < b.date ? 1 : -1))
  }, [data, tChart])
  // Oldest first, as the slider runs.
  const days = useMemo(
    () => [...new Set(changes.map((c) => startOfDay(c.date)))].sort((a, b) => a - b),
    [changes]
  )
  // One past the last day is now.
  const [chosen, setChosen] = useState<number | null>(null)
  const index = chosen ?? days.length
  const day = days[index]
  const past = useMemo(
    () =>
      day === undefined
        ? data
        : clinicalAt(data, new Date(new Date(day).setHours(23, 59, 59, 999))),
    [data, day]
  )
  const shown = day === undefined ? [] : changes.filter((c) => startOfDay(c.date) === day)
  const date = (value: string | number) =>
    fmt.formatDate(typeof value === 'number' ? new Date(value) : value)

  const line = (c: Change, withDate?: boolean) => (
    <li key={c.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
      <Badge variant={c.kind === 'performed' || c.kind === 'resolved' ? 'default' : 'secondary'}>
        {t(`kind.${c.kind}`)}
      </Badge>
      <span className="font-medium">{c.name}</span>
      <span className="text-muted-foreground">
        {c.teeth ? t('teeth', { teeth: c.teeth }) : t('wholeMouth')}
      </span>
      {withDate && <span className="ml-auto text-muted-foreground">{date(c.date)}</span>}
    </li>
  )

  return (
    <div className="space-y-6">
      {days.length > 0 && (
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
            <CardTitle>{t('title')}</CardTitle>
            <Button
              size="sm"
              variant="outline"
              disabled={day === undefined}
              onClick={() => setChosen(null)}
            >
              {t('backToNow')}
            </Button>
          </CardHeader>
          <CardContent>
            <input
              type="range"
              className="w-full"
              min={0}
              max={days.length}
              step={1}
              value={index}
              aria-label={t('slider')}
              aria-valuetext={day === undefined ? t('now') : date(day)}
              onChange={(e) => setChosen(Number(e.target.value))}
            />
            <div className="flex justify-between text-sm text-muted-foreground">
              <button type="button" className="hover:underline" onClick={() => setChosen(0)}>
                {date(days[0])}
              </button>
              <button type="button" className="hover:underline" onClick={() => setChosen(null)}>
                {t('now')}
              </button>
            </div>
          </CardContent>
        </Card>
      )}

      <Odontogram
        // Its own state, such as the selected tooth, belongs to one day.
        key={day ?? 'now'}
        patientId={patient.id}
        data={past}
        canEdit={false}
        title={day === undefined ? t('chartNow') : t('chartOn', { date: date(day) })}
        onChanged={() => {}}
      />

      {shown.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>{t('changes')}</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y">{shown.map((c) => line(c))}</ul>
          </CardContent>
        </Card>
      )}

      <PatientTreatments patient={patient} />

      <Card>
        <CardContent className="pt-6">
          <details>
            <summary className="cursor-pointer font-semibold">
              {t('allChanges')} ({changes.length})
            </summary>
            {changes.length === 0 ? (
              <p className="py-6 text-center text-muted-foreground">{t('noChanges')}</p>
            ) : (
              <ul className="mt-3 divide-y">{changes.map((c) => line(c, true))}</ul>
            )}
          </details>
        </CardContent>
      </Card>
    </div>
  )
}
