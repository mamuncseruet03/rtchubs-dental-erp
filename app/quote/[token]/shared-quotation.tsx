'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { CheckCircle2, Loader2 } from 'lucide-react'
import {
  BillCard,
  BillLines,
  BillTotalsList,
  Facts,
  useBillFormat,
  type BillLine,
  type BillTotals,
  type Letterhead,
} from '@/components/billing/bill-parts'
import { QuotationStatus } from '@/components/billing/quotation-status'
import { AnswerForm, type Answer } from '@/components/billing/sign-fields'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

interface Shared {
  quotationNo: string
  version: number
  status: string
  expired: boolean
  validFrom: string
  validUntil: string | null
  subtotal: string
  discountAmount: string
  taxComponents: BillTotals['tax'] | null
  totalAmount: string
  patientNotes: string | null
  patient: { firstName: string; lastName: string }
  hospital: Letterhead
  items: BillLine[]
}

export function SharedQuotation({ token, clinic }: { token: string; clinic: string }) {
  const t = useTranslations('quotations')
  const tPublic = useTranslations('quotations.public')
  const tSign = useTranslations('quotations.sign')
  const { money, day } = useBillFormat()
  const [phone, setPhone] = useState('')
  const [quotation, setQuotation] = useState<Shared | null>(null)
  const [answering, setAnswering] = useState<'accept' | 'reject' | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const ask = async (answer?: Answer) => {
    setBusy(true)
    setError('')
    try {
      const res = await fetch(`/api/public/quotation/${token}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, answer }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || t('failed'))
      setQuotation(data)
      setAnswering(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('failed'))
    } finally {
      setBusy(false)
    }
  }

  const problem = error && (
    <p role="alert" className="text-sm text-destructive">
      {error}
    </p>
  )

  if (!quotation) {
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center p-4">
        <BillCard title={clinic}>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault()
              ask()
            }}
          >
            <p>{tPublic('intro')}</p>
            <div className="space-y-2">
              <Label htmlFor="quote-phone">{tPublic('digits')}</Label>
              <Input
                id="quote-phone"
                inputMode="numeric"
                autoComplete="off"
                required
                pattern="\d{4}"
                maxLength={4}
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))}
              />
            </div>
            {problem}
            <Button type="submit" className="w-full" disabled={busy || phone.length !== 4}>
              {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {tPublic('open')}
            </Button>
          </form>
        </BillCard>
      </main>
    )
  }

  const { hospital } = quotation
  return (
    <main className="mx-auto max-w-2xl space-y-6 p-4 py-8">
      <header>
        <p className="text-sm text-muted-foreground">
          {[hospital.name, hospital.phone].filter(Boolean).join(' · ')}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold">
            {t('one')} {quotation.quotationNo}
          </h1>
          <QuotationStatus status={quotation.status} expired={quotation.expired} />
        </div>
        <p>
          {quotation.patient.firstName} {quotation.patient.lastName}
        </p>
      </header>

      <BillCard title={t('about')}>
        <Facts
          facts={[
            [t('validFrom'), day(quotation.validFrom)],
            [t('validUntil'), quotation.validUntil ? day(quotation.validUntil) : t('noEndDate')],
            [
              t('notes'),
              quotation.patientNotes && (
                <span className="whitespace-pre-line">{quotation.patientNotes}</span>
              ),
            ],
          ]}
        />
      </BillCard>
      <BillCard title={t('treatments')}>
        <BillLines lines={quotation.items} subtotal={quotation.subtotal} />
      </BillCard>
      <BillCard title={t('total')}>
        <BillTotalsList
          totals={{
            subtotal: quotation.subtotal,
            discountAmount: quotation.discountAmount,
            tax: quotation.taxComponents ?? [],
            totalAmount: quotation.totalAmount,
          }}
        />
      </BillCard>

      {quotation.status === 'SENT' && !quotation.expired ? (
        <BillCard title={answering ? tSign(`${answering}Title`) : tPublic('yourAnswer')}>
          {answering ? (
            <div className="space-y-4">
              <AnswerForm
                accept={answering === 'accept'}
                patientName={`${quotation.patient.firstName} ${quotation.patient.lastName}`}
                total={money(quotation.totalAmount)}
                saving={busy}
                onAnswer={ask}
              />
              {problem}
              <Button variant="ghost" className="w-full" onClick={() => setAnswering(null)}>
                {tPublic('back')}
              </Button>
            </div>
          ) : (
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button className="flex-1" onClick={() => setAnswering('accept')}>
                {tSign('accept')}
              </Button>
              <Button variant="outline" className="flex-1" onClick={() => setAnswering('reject')}>
                {tSign('reject')}
              </Button>
            </div>
          )}
        </BillCard>
      ) : (
        <p className="flex items-center justify-center gap-2 text-center" aria-live="polite">
          {quotation.status === 'ACCEPTED' && <CheckCircle2 className="h-5 w-5 text-green-700" />}
          {quotation.expired
            ? tPublic('expired')
            : tPublic(quotation.status === 'ACCEPTED' ? 'accepted' : 'rejected')}
        </p>
      )}
    </main>
  )
}
