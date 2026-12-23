'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { BellRing, CalendarPlus, FileText, Receipt, StickyNote } from 'lucide-react'
import { Patient360 } from '@/components/ai/patient-360'
import { useClinicFormatters } from '@/components/i18n/clinic-locale-provider'
import { RecallForm } from '@/components/schedule/recall-form'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { Switch } from '@/components/ui/switch'
import { useToast } from '@/hooks/use-toast'
import { formatTime } from '@/lib/appointment-utils'
import { planProgress, type ClinicalData, type ClinicalVisit } from '../clinical-types'
import { PatientNotes } from '../notes'
import { MedicalHistoryCard } from './info'
import type { Patient } from './types'

interface SummaryProps {
  patient: Patient
  data: ClinicalData | null
  role?: string
  /** Opens another tab, and a view in it. */
  onOpen: (tab: string, view?: string) => void
}

/** The patient at a glance, and the usual next steps. */
export function PatientSummary({ patient, data, role, onOpen }: SummaryProps) {
  const t = useTranslations('record.summary')
  const tChart = useTranslations('clinical.chart')
  const fmt = useClinicFormatters()
  const plan =
    data?.plans.find((p) => p.status === 'IN_PROGRESS') ??
    data?.plans.find((p) => !['COMPLETED', 'CANCELLED'].includes(p.status))
  const progress = plan && planProgress(plan.items)
  const findings = data?.findings.filter((f) => !f.resolvedDate && f.condition !== 'HEALTHY') ?? []
  const book = `/schedule?book=${patient.id}`

  const visit = (v: ClinicalVisit) => (
    <Link href={`/appointments/${v.id}`} className="block hover:underline">
      <p className="text-lg font-semibold">
        {fmt.formatDate(v.date, { timeZone: 'UTC' })}, {formatTime(v.time)}
      </p>
      <p className="text-sm text-muted-foreground">
        Dr. {v.doctor.firstName} {v.doctor.lastName}
      </p>
    </Link>
  )
  const more = (label: string, open: () => void) => (
    <Button variant="link" className="h-auto p-0" onClick={open}>
      {label}
    </Button>
  )

  return (
    <div className="space-y-6">
      <Patient360 patientId={patient.id} />

      {data && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <Tile title={t('activePlan')}>
            {plan && progress ? (
              <div className="space-y-2">
                <Link
                  href={`/treatments/plans/${plan.id}`}
                  className="text-lg font-semibold hover:underline"
                >
                  {plan.title}
                </Link>
                <Progress value={progress.percent} aria-label={t('activePlan')} />
                <p className="text-sm text-muted-foreground">
                  {t('progress', { done: progress.done, total: progress.total })}
                </p>
              </div>
            ) : (
              <p className="text-muted-foreground">{t('noPlan')}</p>
            )}
            {more(t('allPlans'), () => onOpen('clinical', 'plans'))}
          </Tile>
          <Tile title={t('nextVisit')}>
            {data.nextVisit ? (
              visit(data.nextVisit)
            ) : (
              <p className="text-muted-foreground">{t('noNextVisit')}</p>
            )}
            <Link href={book} className="text-sm text-primary hover:underline">
              {t('book')}
            </Link>
          </Tile>
          <Tile title={t('lastVisit')}>
            {data.lastVisit ? (
              visit(data.lastVisit)
            ) : (
              <p className="text-muted-foreground">{t('noLastVisit')}</p>
            )}
            {more(t('allVisits'), () => onOpen('clinical', 'appointments'))}
          </Tile>
          <Tile title={t('balance')}>
            <p
              className={`text-lg font-semibold ${data.balance.due > 0 ? 'text-red-600 dark:text-red-400' : ''}`}
            >
              {fmt.formatCurrency(data.balance.due)}
            </p>
            <p className="text-sm text-muted-foreground">
              {t('balanceDetail', {
                billed: fmt.formatCurrency(data.balance.billed),
                paid: fmt.formatCurrency(data.balance.paid),
              })}
            </p>
            {more(t('openBilling'), () => onOpen('administration', 'billing'))}
          </Tile>
          <Tile title={t('diagnoses')}>
            {findings.length === 0 ? (
              <p className="text-muted-foreground">{t('noDiagnoses')}</p>
            ) : (
              <ul className="text-sm">
                {findings.slice(0, 3).map((f) => (
                  <li key={f.id}>
                    {f.toothNumber}: {tChart(`condition.${f.condition}`)}
                  </li>
                ))}
                {findings.length > 3 && (
                  <li className="text-muted-foreground">
                    {t('moreDiagnoses', { count: findings.length - 3 })}
                  </li>
                )}
              </ul>
            )}
            {more(t('openChart'), () => onOpen('clinical', 'diagnosis'))}
          </Tile>
          <Tile title={t('quickActions')}>
            <div className="grid grid-cols-2 gap-2">
              <Button asChild variant="outline" size="sm">
                <Link href={book}>
                  <CalendarPlus className="mr-2 h-4 w-4" />
                  {t('visit')}
                </Link>
              </Button>
              <Button asChild variant="outline" size="sm">
                <Link href={`/billing/invoices/new?patientId=${patient.id}`}>
                  <Receipt className="mr-2 h-4 w-4" />
                  {t('newInvoice')}
                </Link>
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => onOpen('administration', 'documents')}
              >
                <FileText className="mr-2 h-4 w-4" />
                {t('document')}
              </Button>
              <Button variant="outline" size="sm" onClick={() => onOpen('clinical', 'diagnosis')}>
                <StickyNote className="mr-2 h-4 w-4" />
                {t('openChart')}
              </Button>
            </div>
          </Tile>
        </div>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          <MedicalHistoryCard
            patient={patient}
            action={
              <Button asChild size="sm" variant="ghost">
                <Link href={`/patients/${patient.id}/edit`}>{t('editHistory')}</Link>
              </Button>
            }
          />
          {role && ['ADMIN', 'DOCTOR', 'RECEPTIONIST'].includes(role) && (
            <>
              <Recalls patient={patient} />
              <Preferences patientId={patient.id} />
            </>
          )}
        </div>
        <PatientNotes patientId={patient.id} role={role} />
      </div>
    </div>
  )
}

function Tile({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">{children}</CardContent>
    </Card>
  )
}

interface Recall {
  id: string
  reason: string
  dueDate: string
  status: string
}

function Recalls({ patient }: { patient: Patient }) {
  const t = useTranslations('record.summary')
  const tRecall = useTranslations('schedule.recalls')
  const fmt = useClinicFormatters()
  const [data, setData] = useState<{ today: string; recalls: Recall[] } | null>(null)
  const [adding, setAdding] = useState(false)

  const load = useCallback(async () => {
    const res = await fetch(`/api/recalls?patientId=${patient.id}`).catch(() => null)
    if (!res?.ok) return
    const result = await res.json()
    if (result.recalls) setData(result)
  }, [patient.id])
  useEffect(() => {
    load()
  }, [load])

  if (!data) return null
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle>{t('recalls')}</CardTitle>
        <Button size="sm" variant="outline" onClick={() => setAdding(true)}>
          <BellRing className="mr-2 h-4 w-4" />
          {t('setRecall')}
        </Button>
      </CardHeader>
      <CardContent>
        {data.recalls.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('noRecalls')}</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {data.recalls.map((r) => (
              <li key={r.id} className="flex items-center gap-2">
                <span className="flex-1">
                  {fmt.formatDate(r.dueDate, { timeZone: 'UTC' })}: {tRecall(`reasons.${r.reason}`)}
                </span>
                <Badge variant="secondary">{t(`recallStatus.${r.status}`)}</Badge>
              </li>
            ))}
          </ul>
        )}
        <Link href="/schedule/recalls" className="mt-3 block text-sm text-primary hover:underline">
          {t('allRecalls')}
        </Link>
      </CardContent>
      {adding && (
        <RecallForm
          today={data.today}
          patient={patient}
          onClose={() => setAdding(false)}
          onSaved={() => {
            setAdding(false)
            load()
          }}
        />
      )}
    </Card>
  )
}

const CHANNELS = ['emailEnabled', 'whatsappEnabled', 'smsEnabled'] as const
const MESSAGES = [
  'appointmentReminders',
  'paymentReminders',
  'promotionalMessages',
  'birthdayWishes',
] as const
type Preference = (typeof CHANNELS)[number] | (typeof MESSAGES)[number]

/** Which messages may reach the patient, and how. */
function Preferences({ patientId }: { patientId: string }) {
  const t = useTranslations('record.preferences')
  const { toast } = useToast()
  const [values, setValues] = useState<Record<Preference, boolean> | null>(null)
  const url = `/api/patients/${patientId}/preferences`

  useEffect(() => {
    fetch(url)
      .then((res) => (res.ok ? res.json() : null))
      .then((saved) => saved && 'smsEnabled' in saved && setValues(saved))
      .catch(() => {})
  }, [url])

  if (!values) return null
  const change = async (key: Preference, on: boolean) => {
    setValues({ ...values, [key]: on })
    const res = await fetch(url, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ [key]: on }),
    }).catch(() => null)
    if (res?.ok) return
    setValues((v) => v && { ...v, [key]: !on })
    toast({ variant: 'destructive', title: t('failed') })
  }
  const row = (key: Preference) => (
    <label key={key} className="flex items-center justify-between gap-4 text-sm">
      {t(key)}
      <Switch checked={values[key]} onCheckedChange={(on) => change(key, on)} />
    </label>
  )
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('title')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">{t('channels')}</p>
        {CHANNELS.map(row)}
        <p className="border-t pt-3 text-sm text-muted-foreground">{t('messages')}</p>
        {MESSAGES.map(row)}
      </CardContent>
    </Card>
  )
}
