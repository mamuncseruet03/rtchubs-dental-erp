'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { CheckCheck, Plus, Trash2 } from 'lucide-react'
import { useClinicFormatters } from '@/components/i18n/clinic-locale-provider'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useConfirmDialog } from '@/components/ui/confirm-dialog'
import { Progress } from '@/components/ui/progress'
import { useToast } from '@/hooks/use-toast'
import { SURFACES } from '@/lib/teeth'
import { isOpenPlan, planProgress, type ClinicalData, type Finding } from '../clinical-types'
import { PatientNotes } from '../notes'
import { Odontogram } from '../odontogram'
import type { Patient } from './types'

interface ClinicalProps {
  patient: Pick<Patient, 'id'>
  data: ClinicalData
  role?: string
  onChanged: () => Promise<void> | void
  autoFocusNote?: boolean
}

/** The tooth chart with what was diagnosed and planned, and the notes beside it. */
export function PatientDiagnosis({ patient, data, role, onChanged, autoFocusNote }: ClinicalProps) {
  const [tooth, setTooth] = useState<number | null>(null)
  const canEdit = role === 'ADMIN' || role === 'DOCTOR'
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
        <Diagnosed data={data} canEdit={canEdit} patientId={patient.id} onChanged={onChanged} />
      </div>
      <PatientNotes
        patientId={patient.id}
        role={role}
        type="DIAGNOSIS"
        tooth={tooth}
        autoFocus={autoFocusNote}
      />
    </div>
  )
}

interface DiagnosedProps {
  patientId: string
  data: ClinicalData
  canEdit: boolean
  onChanged: () => Promise<void> | void
}

function Diagnosed({ patientId, data, canEdit, onChanged }: DiagnosedProps) {
  const t = useTranslations('record.diagnosed')
  const tChart = useTranslations('clinical.chart')
  const fmt = useClinicFormatters()
  const { toast } = useToast()
  const { confirm, ConfirmDialogComponent } = useConfirmDialog()
  const findings = data.findings.filter((f) => !f.resolvedDate && f.condition !== 'HEALTHY')
  const resolved = data.findings.filter((f) => f.resolvedDate)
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
                          `/api/patients/${patientId}/plan-items?itemId=${item.id}`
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
      {ConfirmDialogComponent}
    </Card>
  )
}

export function PatientPlans({ patient, data, role }: Omit<ClinicalProps, 'onChanged'>) {
  const t = useTranslations('record.plans')
  const tStatus = useTranslations('treatments.planStatus')
  const fmt = useClinicFormatters()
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
          <ul className="space-y-3">
            {data.plans.map((plan) => {
              const { done, total, percent } = planProgress(plan.items)
              return (
                <li key={plan.id}>
                  <Link
                    href={`/treatments/plans/${plan.id}`}
                    className="block space-y-2 rounded-md border p-4 hover:border-primary"
                  >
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
                </li>
              )
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
