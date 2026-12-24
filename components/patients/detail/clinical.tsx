'use client'

import { useRef, useState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { BellRing, CalendarPlus, CheckCheck, Plus, StickyNote, Trash2 } from 'lucide-react'
import { useClinicFormatters } from '@/components/i18n/clinic-locale-provider'
import { RecallForm } from '@/components/schedule/recall-form'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useConfirmDialog } from '@/components/ui/confirm-dialog'
import { Progress } from '@/components/ui/progress'
import { useToast } from '@/hooks/use-toast'
import { toDateKey } from '@/lib/schedule'
import { parseTeeth, SURFACES } from '@/lib/teeth'
import { isOpenPlan, planProgress, type ClinicalData, type Finding } from '../clinical-types'
import { PatientNotes } from '../notes'
import { Odontogram } from '../odontogram'
import type { Patient } from './types'

interface ClinicalProps {
  patient: Patient
  data: ClinicalData
  role?: string
  onChanged: () => Promise<void> | void
  autoFocusNote?: boolean
}

/** The tooth chart with what was diagnosed and planned, and the notes beside it. */
export function PatientDiagnosis({ patient, data, role, onChanged, autoFocusNote }: ClinicalProps) {
  const t = useTranslations('record.diagnosed')
  const [tooth, setTooth] = useState<number | null>(null)
  const canEdit = role === 'ADMIN' || role === 'DOCTOR'
  const notes = useRef<HTMLDivElement>(null)
  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="min-w-0 space-y-6">
        <Odontogram
          patientId={patient.id}
          data={data}
          canEdit={canEdit}
          onChanged={onChanged}
          onTooth={setTooth}
        />
        <Diagnosed
          data={data}
          canEdit={canEdit}
          patient={patient}
          onChanged={onChanged}
          onNote={(about) => {
            setTooth(about)
            notes.current?.querySelector('textarea')?.focus()
          }}
        />
        {canEdit && (
          <Card>
            <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-6">
              <div>
                <p className="font-medium">{t('complete')}</p>
                <p className="text-sm text-muted-foreground">{t('completeHint')}</p>
              </div>
              <Button asChild>
                <Link href={`/treatments/plans/new?patientId=${patient.id}`}>
                  <Plus className="mr-2 h-4 w-4" />
                  {t('createPlan')}
                </Link>
              </Button>
            </CardContent>
          </Card>
        )}
      </div>
      <div ref={notes}>
        <PatientNotes
          patientId={patient.id}
          role={role}
          type="DIAGNOSIS"
          tooth={tooth}
          autoFocus={autoFocusNote}
        />
      </div>
    </div>
  )
}

interface DiagnosedProps {
  patient: Patient
  data: ClinicalData
  canEdit: boolean
  onChanged: () => Promise<void> | void
  /** A note on this tooth is wanted. */
  onNote: (tooth: number | null) => void
}

function Diagnosed({ patient, data, canEdit, onChanged, onNote }: DiagnosedProps) {
  const t = useTranslations('record.diagnosed')
  const tChart = useTranslations('clinical.chart')
  const fmt = useClinicFormatters()
  const { toast } = useToast()
  const { confirm, ConfirmDialogComponent } = useConfirmDialog()
  const findings = data.findings.filter((f) => !f.resolvedDate && f.condition !== 'HEALTHY')
  const resolved = data.findings.filter((f) => f.resolvedDate)
  const performed = data.treatments.filter((x) => x.status === 'COMPLETED')
  const [recall, setRecall] = useState<string | null>(null)
  // Only plans that can still change; the others are dealt with on their page.
  const planned = data.plans
    .filter((p) => isOpenPlan(p))
    .flatMap((plan) => plan.items.map((item) => ({ ...item, plan })))
    .filter((i) => i.status === 'PENDING')

  const send = async (url: string, method: string, body?: unknown) => {
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    })
    if (!res.ok) {
      toast({
        variant: 'destructive',
        title: t('failed'),
        description: (await res.json().catch(() => ({}))).error,
      })
    }
    await onChanged()
  }
  const remove = async (name: string, url: string) => {
    const ok = await confirm({
      title: t('removeTitle'),
      description: t('removeDesc', { name }),
      confirmLabel: t('remove'),
    })
    if (ok) await send(url, 'DELETE')
  }
  const describe = (f: Finding) =>
    [
      SURFACES.filter((s) => f[s])
        .map((s) => tChart(`surfaces.${s}`))
        .join(', '),
      tChart.has(`severity.${f.severity}`) && tChart(`severity.${f.severity}`),
      fmt.formatDate(f.diagnosedDate),
      f.notes,
    ]
      .filter(Boolean)
      .join(' · ')

  return (
    <Card>
      <CardContent className="space-y-3 pt-6">
        <details open>
          <summary className="cursor-pointer font-semibold">
            {t('title')} ({findings.length})
          </summary>
          {findings.length === 0 ? (
            <div className="py-8 text-center">
              <p className="font-medium">{t('empty')}</p>
              <p className="text-sm text-muted-foreground">{t('emptyHint')}</p>
            </div>
          ) : (
            <ul className="mt-3 divide-y">
              {findings.map((f) => (
                <li key={f.id} className="flex items-center gap-3 py-2 text-sm">
                  <Badge variant="outline">{f.toothNumber}</Badge>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{tChart(`condition.${f.condition}`)}</p>
                    <p className="text-muted-foreground">{describe(f)}</p>
                  </div>
                  {canEdit && (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          send(`/api/dental-chart/${f.id}`, 'PUT', {
                            resolvedDate: new Date().toISOString(),
                          })
                        }
                      >
                        <CheckCheck className="mr-1 h-4 w-4" />
                        {t('resolve')}
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={t('remove')}
                        onClick={() =>
                          remove(
                            `${f.toothNumber} ${tChart(`condition.${f.condition}`)}`,
                            `/api/dental-chart/${f.id}`
                          )
                        }
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
        </details>

        {planned.length > 0 && (
          <details open className="border-t pt-3">
            <summary className="cursor-pointer font-semibold">
              {t('planned')} ({planned.length})
            </summary>
            <ul className="mt-3 divide-y">
              {planned.map((item) => (
                <li key={item.id} className="flex items-center gap-3 py-2 text-sm">
                  <Badge variant="outline">{item.toothNumbers ?? t('wholeMouth')}</Badge>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{item.procedure.name}</p>
                    <Link
                      href={`/treatments/plans/${item.plan.id}`}
                      className="text-muted-foreground hover:underline"
                    >
                      {item.plan.title}
                    </Link>
                  </div>
                  <span>{fmt.formatCurrency(item.estimatedCost)}</span>
                  {canEdit && (
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={t('remove')}
                      onClick={() =>
                        remove(
                          item.procedure.name,
                          `/api/patients/${patient.id}/plan-items?itemId=${item.id}`
                        )
                      }
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </details>
        )}

        {performed.length > 0 && (
          <details open className="border-t pt-3">
            <summary className="cursor-pointer font-semibold">
              {t('performed')} ({performed.length})
            </summary>
            <ul className="mt-3 divide-y">
              {performed.map((x) => (
                <li key={x.id} className="flex items-center gap-3 py-2 text-sm">
                  <Badge variant="outline">{x.toothNumbers || t('wholeMouth')}</Badge>
                  <div className="min-w-0 flex-1">
                    <Link href={`/treatments/${x.id}`} className="font-medium hover:underline">
                      {x.procedure.name}
                    </Link>
                    <p className="text-muted-foreground">
                      {fmt.formatDate(x.endTime ?? x.createdAt)} · Dr. {x.doctor.firstName}{' '}
                      {x.doctor.lastName}
                    </p>
                  </div>
                  {canEdit && (
                    <>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={t('note', { name: x.procedure.name })}
                        title={t('note', { name: x.procedure.name })}
                        onClick={() => onNote(parseTeeth(x.toothNumbers)[0] ?? null)}
                      >
                        <StickyNote className="h-4 w-4" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={t('recall', { name: x.procedure.name })}
                        title={t('recall', { name: x.procedure.name })}
                        onClick={() =>
                          setRecall([x.procedure.name, x.toothNumbers].filter(Boolean).join(', '))
                        }
                      >
                        <BellRing className="h-4 w-4" />
                      </Button>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </details>
        )}

        {resolved.length > 0 && (
          <details className="border-t pt-3">
            <summary className="cursor-pointer font-semibold">
              {t('resolved')} ({resolved.length})
            </summary>
            <ul className="mt-3 space-y-1 text-sm text-muted-foreground">
              {resolved.map((f) => (
                <li key={f.id}>
                  {f.toothNumber}: {tChart(`condition.${f.condition}`)}, {describe(f)}
                </li>
              ))}
            </ul>
          </details>
        )}
      </CardContent>
      {recall !== null && (
        <RecallForm
          today={toDateKey(new Date())}
          patient={patient}
          reason="FOLLOW_UP"
          notes={recall}
          onClose={() => setRecall(null)}
          onSaved={() => {
            setRecall(null)
            toast({ title: t('recallSaved') })
          }}
        />
      )}
      {ConfirmDialogComponent}
    </Card>
  )
}

export function PatientPlans({ patient, data, role }: Omit<ClinicalProps, 'onChanged'>) {
  const t = useTranslations('record.plans')
  const tStatus = useTranslations('treatments.planStatus')
  const fmt = useClinicFormatters()
  const isClosed = (p: ClinicalData['plans'][number]) =>
    ['COMPLETED', 'CANCELLED'].includes(p.status)
  const groups = (
    [
      ['active', data.plans.filter((p) => !isClosed(p))],
      ['closed', data.plans.filter(isClosed)],
    ] as const
  ).filter(([, plans]) => plans.length > 0)
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle>{t('title')}</CardTitle>
        {(role === 'ADMIN' || role === 'DOCTOR') && (
          <Button asChild>
            <Link href={`/treatments/plans/new?patientId=${patient.id}`}>
              <Plus className="mr-2 h-4 w-4" />
              {t('new')}
            </Link>
          </Button>
        )}
      </CardHeader>
      <CardContent>
        {data.plans.length === 0 ? (
          <p className="py-12 text-center text-muted-foreground">{t('empty')}</p>
        ) : (
          groups.map(([group, plans]) => (
            <section key={group} className="mb-6 last:mb-0">
              <h3 className="mb-2 text-xs font-semibold text-muted-foreground uppercase">
                {t(`group.${group}`)}
              </h3>
              <ul className="space-y-3">
                {plans.map((plan) => {
                  const { done, total, percent } = planProgress(plan.items)
                  return (
                    <li key={plan.id} className="rounded-md border hover:border-primary">
                      <Link href={`/treatments/plans/${plan.id}`} className="block space-y-2 p-4">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium">{plan.title}</span>
                          <span className="text-sm text-muted-foreground">{plan.planNumber}</span>
                          <Badge variant="secondary">{tStatus(plan.status)}</Badge>
                          <span className="ml-auto font-medium">
                            {fmt.formatCurrency(plan.estimatedCost)}
                          </span>
                        </div>
                        <Progress value={percent} aria-label={t('progress', { done, total })} />
                        <p className="text-sm text-muted-foreground">
                          {t('progress', { done, total })} · {fmt.formatDate(plan.createdAt)}
                        </p>
                      </Link>
                      {group === 'active' && (
                        <div className="px-4 pb-4">
                          <Button asChild size="sm" variant="outline">
                            <Link href={`/schedule?book=${patient.id}`}>
                              <CalendarPlus className="mr-2 h-4 w-4" />
                              {t('book')}
                            </Link>
                          </Button>
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
            </section>
          ))
        )}
      </CardContent>
    </Card>
  )
}
