'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { ArrowLeft, Loader2, Plus, Trash2 } from 'lucide-react'
import { useClinicLocale } from '@/components/i18n/clinic-locale-provider'
import { selectClass } from '@/components/schedule/types'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { quotationTotals } from '@/lib/quotation'
import { addDays } from '@/lib/schedule'
import { BillCard, BillTotalsList, useBillFormat } from './bill-parts'

type DiscountType = 'FIXED' | 'PERCENTAGE'

interface Patient {
  id: string
  patientId: string
  firstName: string
  lastName: string
}

interface Line {
  key: string
  procedureId: string | null
  planItemId: string | null
  description: string
  toothNumbers: string
  quantity: number
  unitPrice: number
  discountType: DiscountType
  discountValue: number
  taxable: boolean
}

const VALID_DAYS = 30
const localToday = () => {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}
const newLine = (values: Partial<Line> = {}): Line => ({
  key: Math.random().toString(36).slice(2),
  procedureId: null,
  planItemId: null,
  description: '',
  toothNumbers: '',
  quantity: 1,
  unitPrice: 0,
  discountType: 'FIXED',
  discountValue: 0,
  taxable: true,
  ...values,
})

const load = async (url: string) => {
  const res = await fetch(url)
  if (!res.ok) throw new Error()
  return res.json()
}

/** A new quotation, by hand or from a treatment plan, or a draft to change. */
export function QuotationEditor({ quotationId }: { quotationId?: string }) {
  const t = useTranslations('quotations')
  const tForm = useTranslations('quotations.form')
  const tCommon = useTranslations('common')
  const router = useRouter()
  const query = useSearchParams()
  const planId = query.get('planId')
  const wantedPatient = query.get('patientId')
  const { country, vatRate } = useClinicLocale()
  const { money, currency, locale } = useBillFormat()
  const sign =
    new Intl.NumberFormat(locale, { style: 'currency', currency, currencyDisplay: 'narrowSymbol' })
      .formatToParts(0)
      .find((part) => part.type === 'currency')?.value ?? currency

  const [state, setState] = useState<'loading' | 'ready' | 'failed' | 'closed'>('loading')
  const [patient, setPatient] = useState<Patient | null>(null)
  const [search, setSearch] = useState('')
  const [found, setFound] = useState<Patient[]>([])
  const [procedures, setProcedures] = useState<{ id: string; name: string; basePrice: string }[]>(
    []
  )
  const [treatmentPlanId, setPlan] = useState<string | null>(null)
  const [validFrom, setFrom] = useState(localToday)
  const [validUntil, setUntil] = useState(() => addDays(localToday(), VALID_DAYS))
  const [lines, setLines] = useState<Line[]>([])
  const [discountType, setDiscountType] = useState<DiscountType>('FIXED')
  const [discountValue, setDiscountValue] = useState(0)
  const [patientNotes, setPatientNotes] = useState('')
  const [internalNotes, setInternalNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const start = async () => {
      const catalogue = load('/api/procedures?all=true&isActive=true')
      if (quotationId) {
        const q = await load(`/api/quotations/${quotationId}`)
        if (q.status !== 'DRAFT') return setState('closed')
        setPatient(q.patient)
        setPlan(q.treatmentPlanId)
        setFrom(q.validFrom.slice(0, 10))
        setUntil(q.validUntil?.slice(0, 10) ?? '')
        setDiscountType(q.discountType ?? 'FIXED')
        setDiscountValue(Number(q.discountValue))
        setPatientNotes(q.patientNotes ?? '')
        setInternalNotes(q.internalNotes ?? '')
        setLines(
          q.items.map((item: Line & { id: string }) =>
            newLine({
              ...item,
              key: item.id,
              toothNumbers: item.toothNumbers ?? '',
              unitPrice: Number(item.unitPrice),
              discountType: item.discountType ?? 'FIXED',
              discountValue: Number(item.discountValue),
            })
          )
        )
      } else if (planId) {
        const plan = await load(`/api/treatment-plans/${planId}`)
        setPatient(plan.patient)
        setPlan(plan.id)
        setLines(
          plan.items
            .filter((item: { status: string }) => item.status !== 'CANCELLED')
            .map(
              (item: {
                id: string
                toothNumbers: string | null
                estimatedCost: string
                procedure: { id: string; name: string }
              }) =>
                newLine({
                  procedureId: item.procedure.id,
                  planItemId: item.id,
                  description: item.procedure.name,
                  toothNumbers: item.toothNumbers ?? '',
                  unitPrice: Number(item.estimatedCost),
                })
            )
        )
      } else if (wantedPatient) {
        setPatient((await load(`/api/patients/${wantedPatient}`)).patient)
      }
      setProcedures((await catalogue).procedures ?? [])
      setState('ready')
    }
    start().catch(() => setState('failed'))
  }, [quotationId, planId, wantedPatient])

  useEffect(() => {
    if (search.trim().length < 2) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      fetch(`/api/patients?search=${encodeURIComponent(search.trim())}&limit=8`, {
        signal: controller.signal,
      })
        .then((res) => (res.ok ? res.json() : { patients: [] }))
        .then((data) => setFound(data.patients))
        .catch(() => {})
    }, 250)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [search])

  if (state === 'loading') return <Skeleton className="h-96" />
  if (state !== 'ready') {
    return (
      <div className="space-y-4">
        <p>{state === 'closed' ? tForm('closed') : t('loadFailed')}</p>
        <Button asChild variant="outline">
          <Link href={quotationId ? `/billing/quotations/${quotationId}` : '/billing/quotations'}>
            {t('back')}
          </Link>
        </Button>
      </div>
    )
  }

  const change = (key: string, values: Partial<Line>) =>
    setLines((all) => all.map((line) => (line.key === key ? { ...line, ...values } : line)))
  const totals = quotationTotals(lines, { discountType, discountValue }, { country, vatRate })
  const complete =
    !!patient && lines.length > 0 && lines.every((line) => line.description.trim().length > 0)

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!complete) return
    setSaving(true)
    setError('')
    try {
      const res = await fetch(quotationId ? `/api/quotations/${quotationId}` : '/api/quotations', {
        method: quotationId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patientId: patient.id,
          treatmentPlanId,
          validFrom,
          validUntil: validUntil || null,
          discountType,
          discountValue,
          patientNotes,
          internalNotes,
          items: lines.map(({ key: _key, ...line }) => line),
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || t('failed'))
      router.push(`/billing/quotations/${data.id}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('failed'))
      setSaving(false)
    }
  }

  const number = (value: string) => Math.max(0, Number.parseFloat(value) || 0)
  return (
    <form onSubmit={save} className="space-y-6">
      <div className="flex items-center gap-4">
        <Button asChild variant="ghost" size="icon">
          <Link
            aria-label={t('back')}
            href={quotationId ? `/billing/quotations/${quotationId}` : '/billing/quotations'}
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </Button>
        <h1 className="text-3xl font-bold tracking-tight">
          {quotationId ? tForm('editTitle') : t('new')}
        </h1>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <BillCard title={tForm('patient')}>
            {patient ? (
              <div className="flex items-center justify-between gap-4">
                <p className="font-medium">
                  {patient.firstName} {patient.lastName}{' '}
                  <span className="text-sm font-normal text-muted-foreground">
                    {patient.patientId}
                  </span>
                </p>
                {!quotationId && !planId && (
                  <Button type="button" variant="outline" onClick={() => setPatient(null)}>
                    {tForm('change')}
                  </Button>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                <Label htmlFor="quote-patient">{tForm('findPatient')}</Label>
                <Input
                  id="quote-patient"
                  type="search"
                  autoComplete="off"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value)
                    setFound([])
                  }}
                />
                {found.length > 0 && (
                  <ul className="divide-y rounded-md border">
                    {found.map((p) => (
                      <li key={p.id}>
                        <button
                          type="button"
                          className="w-full px-3 py-2 text-left hover:bg-muted"
                          onClick={() => {
                            setPatient(p)
                            setSearch('')
                            setFound([])
                          }}
                        >
                          {p.firstName} {p.lastName}{' '}
                          <span className="text-sm text-muted-foreground">{p.patientId}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="quote-from">{t('validFrom')}</Label>
                <Input
                  id="quote-from"
                  type="date"
                  required
                  value={validFrom}
                  onChange={(e) => setFrom(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="quote-until">{t('validUntil')}</Label>
                <Input
                  id="quote-until"
                  type="date"
                  min={validFrom}
                  value={validUntil}
                  onChange={(e) => setUntil(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">{tForm('noEnd')}</p>
              </div>
            </div>
          </BillCard>

          <BillCard title={t('treatments')}>
            <ul className="space-y-6">
              {lines.map((line, index) => {
                const id = (name: string) => `quote-${line.key}-${name}`
                return (
                  <li key={line.key} className="space-y-3 rounded-md border p-4">
                    <div className="flex items-end gap-2">
                      <div className="min-w-0 flex-1 space-y-1">
                        <Label htmlFor={id('description')}>{t('treatment')}</Label>
                        <Input
                          id={id('description')}
                          required
                          maxLength={190}
                          value={line.description}
                          onChange={(e) => change(line.key, { description: e.target.value })}
                        />
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={tForm('remove', { number: index + 1 })}
                        onClick={() => setLines((all) => all.filter((l) => l.key !== line.key))}
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                      <div className="space-y-1">
                        <Label htmlFor={id('teeth')}>{tForm('teeth')}</Label>
                        <Input
                          id={id('teeth')}
                          maxLength={100}
                          value={line.toothNumbers}
                          onChange={(e) => change(line.key, { toothNumbers: e.target.value })}
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor={id('quantity')}>{t('quantity')}</Label>
                        <Input
                          id={id('quantity')}
                          type="number"
                          min={1}
                          max={999}
                          step={1}
                          value={line.quantity}
                          onChange={(e) =>
                            change(line.key, {
                              quantity: Math.max(1, Number.parseInt(e.target.value) || 1),
                            })
                          }
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor={id('price')}>{t('price')}</Label>
                        <Input
                          id={id('price')}
                          type="number"
                          min={0}
                          step="0.01"
                          value={line.unitPrice}
                          onChange={(e) => change(line.key, { unitPrice: number(e.target.value) })}
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor={id('discount')}>{t('discount')}</Label>
                        <div className="flex gap-1">
                          <Input
                            id={id('discount')}
                            type="number"
                            min={0}
                            max={line.discountType === 'PERCENTAGE' ? 100 : undefined}
                            step="0.01"
                            value={line.discountValue}
                            onChange={(e) =>
                              change(line.key, { discountValue: number(e.target.value) })
                            }
                          />
                          <select
                            aria-label={tForm('discountKind')}
                            className={cn(selectClass, 'w-16 shrink-0 px-2')}
                            value={line.discountType}
                            onChange={(e) =>
                              change(line.key, { discountType: e.target.value as DiscountType })
                            }
                          >
                            <option value="FIXED">{sign}</option>
                            <option value="PERCENTAGE">%</option>
                          </select>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Checkbox
                          id={id('taxable')}
                          checked={line.taxable}
                          onCheckedChange={(checked) =>
                            change(line.key, { taxable: checked === true })
                          }
                        />
                        <Label htmlFor={id('taxable')}>{tForm('taxable')}</Label>
                      </div>
                      <span className="font-semibold">{money(totals.lines[index].amount)}</span>
                    </div>
                  </li>
                )
              })}
            </ul>
            {lines.length === 0 && (
              <p className="pb-4 text-center text-muted-foreground">{tForm('noLines')}</p>
            )}
            <div className="mt-4 flex flex-col gap-2 sm:flex-row">
              <select
                aria-label={tForm('addProcedure')}
                className={selectClass}
                value=""
                onChange={(e) => {
                  const chosen = procedures.find((p) => p.id === e.target.value)
                  if (!chosen) return
                  setLines((all) => [
                    ...all,
                    newLine({
                      procedureId: chosen.id,
                      description: chosen.name,
                      unitPrice: Number(chosen.basePrice),
                    }),
                  ])
                }}
              >
                <option value="">{tForm('addProcedure')}</option>
                {procedures.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} · {money(p.basePrice)}
                  </option>
                ))}
              </select>
              <Button
                type="button"
                variant="outline"
                onClick={() => setLines((all) => [...all, newLine()])}
              >
                <Plus className="mr-2 h-4 w-4" />
                {tForm('addOther')}
              </Button>
            </div>
          </BillCard>

          <BillCard title={t('notes')}>
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="quote-patient-notes">{t('patientNotes')}</Label>
                <Textarea
                  id="quote-patient-notes"
                  maxLength={5000}
                  value={patientNotes}
                  onChange={(e) => setPatientNotes(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="quote-internal-notes">{t('internalNotes')}</Label>
                <Textarea
                  id="quote-internal-notes"
                  maxLength={5000}
                  value={internalNotes}
                  onChange={(e) => setInternalNotes(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">{tForm('internalHint')}</p>
              </div>
            </div>
          </BillCard>
        </div>

        <div className="lg:sticky lg:top-6 lg:self-start">
          <BillCard title={t('total')}>
            <div className="mb-4 space-y-2">
              <Label htmlFor="quote-discount">{tForm('wholeDiscount')}</Label>
              <div className="flex gap-1">
                <Input
                  id="quote-discount"
                  type="number"
                  min={0}
                  max={discountType === 'PERCENTAGE' ? 100 : undefined}
                  step="0.01"
                  value={discountValue}
                  onChange={(e) => setDiscountValue(number(e.target.value))}
                />
                <select
                  aria-label={tForm('discountKind')}
                  className={cn(selectClass, 'w-16 shrink-0 px-2')}
                  value={discountType}
                  onChange={(e) => setDiscountType(e.target.value as DiscountType)}
                >
                  <option value="FIXED">{sign}</option>
                  <option value="PERCENTAGE">%</option>
                </select>
              </div>
            </div>
            <BillTotalsList totals={{ ...totals, tax: totals.taxComponents }} />
            {error && (
              <p role="alert" className="mt-4 text-sm text-destructive">
                {error}
              </p>
            )}
            <div className="mt-6 space-y-2">
              <Button type="submit" className="w-full" disabled={saving || !complete}>
                {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {tForm('save')}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="w-full"
                onClick={() => router.back()}
              >
                {tCommon('actions.cancel')}
              </Button>
            </div>
          </BillCard>
        </div>
      </div>
    </form>
  )
}
