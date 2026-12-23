'use client'

import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { Plus } from 'lucide-react'
import { useClinicFormatters } from '@/components/i18n/clinic-locale-provider'
import { QuotationList } from '@/components/billing/quotation-list'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import type { ClinicalData, ClinicalPlan } from '../clinical-types'

/** Where a plan's price stands with the patient. */
const answer = (plan: ClinicalPlan) =>
  plan.status === 'CANCELLED'
    ? 'cancelled'
    : plan.consentDate || ['ACCEPTED', 'IN_PROGRESS', 'COMPLETED'].includes(plan.status)
      ? 'accepted'
      : plan.status === 'PROPOSED'
        ? 'sent'
        : 'draft'

/** What each treatment plan is to cost, and whether the patient agreed. */
export function PatientEstimates({
  patientId,
  data,
  role,
}: {
  patientId: string
  data: ClinicalData
  role?: string
}) {
  const t = useTranslations('record.estimates')
  const fmt = useClinicFormatters()
  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <div className="space-y-1.5">
          <CardTitle>{t('title')}</CardTitle>
          <CardDescription>{t('description')}</CardDescription>
        </div>
        {(role === 'ADMIN' || role === 'DOCTOR') && (
          <Button asChild>
            <Link href={`/treatments/plans/new?patientId=${patientId}`}>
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
              const state = answer(plan)
              return (
                <li key={plan.id}>
                  <Link
                    href={`/treatments/plans/${plan.id}`}
                    className="flex flex-wrap items-center gap-3 rounded-md border p-4 hover:border-primary"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 font-medium">
                        {plan.planNumber}
                        <Badge variant={state === 'accepted' ? 'default' : 'secondary'}>
                          {t(`state.${state}`)}
                        </Badge>
                      </div>
                      <p className="text-sm text-muted-foreground">
                        {fmt.formatDate(plan.consentDate ?? plan.createdAt)} · {plan.title}
                      </p>
                    </div>
                    <span className="font-semibold">{fmt.formatCurrency(plan.estimatedCost)}</span>
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
        <Link href="/treatments/plans" className="mt-4 block text-sm text-primary hover:underline">
          {t('all')}
        </Link>
      </CardContent>
    </Card>
  )
}

/** The quotations given to the patient, for those who do the billing. */
export function PatientQuotations({ patientId }: { patientId: string }) {
  const t = useTranslations('quotations')
  return (
    <Card className="mb-6">
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <div className="space-y-1.5">
          <CardTitle>{t('title')}</CardTitle>
          <CardDescription>{t('ofPatient')}</CardDescription>
        </div>
        <Button asChild>
          <Link href={`/billing/quotations/new?patientId=${patientId}`}>
            <Plus className="mr-2 h-4 w-4" />
            {t('new')}
          </Link>
        </Button>
      </CardHeader>
      <CardContent>
        <QuotationList patientId={patientId} />
      </CardContent>
    </Card>
  )
}

/** The patient's account in six figures. */
export function BillingTotals({ data }: { data: ClinicalData }) {
  const t = useTranslations('record.totals')
  const fmt = useClinicFormatters()
  const sum = (states: string[]) =>
    data.plans
      .filter((p) => states.includes(p.status))
      .reduce((total, p) => total + Number(p.estimatedCost), 0)
  const figures = [
    ['budgeted', sum(['PROPOSED', 'ACCEPTED', 'IN_PROGRESS', 'COMPLETED']), ''],
    ['underWay', sum(['ACCEPTED', 'IN_PROGRESS']), 'border-l-4 border-l-blue-600'],
    ['completed', sum(['COMPLETED']), 'border-l-4 border-l-green-600'],
    ['invoiced', data.balance.billed, ''],
    ['paid', data.balance.paid, 'border-l-4 border-l-green-600'],
    ['due', data.balance.due, data.balance.due > 0 ? 'border-l-4 border-l-red-600' : ''],
  ] as const
  return (
    <dl className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-3">
      {figures.map(([key, amount, look]) => (
        <div key={key} className={cn('rounded-lg border bg-card p-4', look)}>
          <dt className="text-sm text-muted-foreground">{t(key)}</dt>
          <dd className="text-xl font-semibold sm:text-2xl">{fmt.formatCurrency(amount)}</dd>
        </div>
      ))}
    </dl>
  )
}
