'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useTranslations } from 'next-intl'
import { useClinicFormatters } from '@/components/i18n/clinic-locale-provider'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { cn } from '@/lib/utils'

/** The parts that a quotation and an invoice have in common. */

type Amount = string | number

export interface BillLine {
  id: string
  description: string
  toothNumbers?: string | null
  /** A code, a number or a doctor's name, in small print. */
  detail?: string
  quantity: number
  unitPrice: Amount
  discountAmount?: Amount
  /** After the line's own discount. */
  amount: Amount
}

export interface BillTotals {
  subtotal: Amount
  discountAmount: Amount
  tax: { code: string; label: string; rate: number; amount: number }[]
  totalAmount: Amount
  paidAmount?: Amount
  balanceAmount?: Amount
}

export interface Letterhead {
  name: string
  country: string | null
  gstNumber: string | null
  logo?: string | null
  address?: string | null
  city?: string | null
  phone?: string | null
  email?: string | null
}

export interface BillPatient {
  id: string
  patientId: string
  firstName: string
  lastName: string
  phone: string
  email: string | null
  address: string | null
  city: string | null
  billingName?: string | null
  billingTaxId?: string | null
  billingEmail?: string | null
  billingAddress?: string | null
}

/** Money on a bill always shows both decimals. */
export function useBillFormat() {
  const { formatCurrency, ...rest } = useClinicFormatters()
  return {
    ...rest,
    money: (amount: Amount) => formatCurrency(amount, { minimumFractionDigits: 2 }),
    /** For a day without a time, which is stored as midnight UTC. */
    day: (date: string) => rest.formatDate(date, { timeZone: 'UTC' }),
  }
}

export function BillCard({
  title,
  action,
  children,
}: {
  title: string
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 border-b px-6 py-4">
        <CardTitle className="text-lg">{title}</CardTitle>
        {action}
      </CardHeader>
      <CardContent className="p-6">{children}</CardContent>
    </Card>
  )
}

/** Labels above their values, in two columns. */
export function Facts({ facts }: { facts: [label: string, value: ReactNode][] }) {
  return (
    <dl className="grid gap-4 sm:grid-cols-2">
      {facts
        .filter(([, value]) => value)
        .map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="wrap-break-word font-medium">{value}</dd>
          </div>
        ))}
    </dl>
  )
}

/** Labels and values on one line each, for the side column. */
export function Rows({ rows }: { rows: [label: string, value: ReactNode][] }) {
  return (
    <dl className="space-y-3 text-sm">
      {rows
        .filter(([, value]) => value)
        .map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="text-right">{value}</dd>
          </div>
        ))}
    </dl>
  )
}

export function BillLines({
  lines,
  subtotal,
  action,
}: {
  lines: BillLine[]
  subtotal: Amount
  /** What can be done with a line, shown after its amount. */
  action?: (line: BillLine) => ReactNode
}) {
  const t = useTranslations('quotations')
  const { money } = useBillFormat()
  return (
    <>
      <ul className="divide-y">
        {lines.map((line) => (
          <li key={line.id} className="flex items-start justify-between gap-4 py-4 first:pt-0">
            <div className="min-w-0">
              <div className="wrap-break-word font-medium">
                {line.description}
                {line.toothNumbers && (
                  <Badge variant="secondary" className="ml-2">
                    {t('tooth', { teeth: line.toothNumbers })}
                  </Badge>
                )}
              </div>
              <p className="text-sm text-muted-foreground">
                {line.quantity} × {money(line.unitPrice)}
                {Number(line.discountAmount) > 0 && (
                  <span className="ml-2 text-green-700 dark:text-green-500">
                    -{money(line.discountAmount!)}
                  </span>
                )}
              </p>
              {line.detail && <p className="text-xs text-muted-foreground">{line.detail}</p>}
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <span className="font-semibold">{money(line.amount)}</span>
              {action?.(line)}
            </div>
          </li>
        ))}
      </ul>
      <p className="flex justify-between border-t pt-3 text-sm text-muted-foreground">
        <span>{t('lineCount', { count: lines.length })}</span>
        <span>
          {t('subtotal')}: {money(subtotal)}
        </span>
      </p>
    </>
  )
}

export function BillTotalsList({ totals }: { totals: BillTotals }) {
  const t = useTranslations('quotations')
  const tInvoice = useTranslations('billing.invoice')
  const { money } = useBillFormat()
  const row = (label: string, value: string, look?: string) => (
    <div key={label} className={cn('flex justify-between gap-4', look)}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  )
  const good = 'text-green-700 dark:text-green-500'
  return (
    <dl className="space-y-2 text-sm">
      {row(t('subtotal'), money(totals.subtotal))}
      {Number(totals.discountAmount) > 0 &&
        row(t('totalDiscount'), `- ${money(totals.discountAmount)}`, good)}
      {totals.tax
        .filter((part) => part.amount > 0)
        .map((part) => {
          const key = part.code.toLowerCase()
          const label = tInvoice.has(key) ? tInvoice(key) : part.label
          return row(`${label} (${part.rate}%)`, money(part.amount))
        })}
      {row(t('total'), money(totals.totalAmount), 'border-t pt-3 text-xl font-bold')}
      {totals.paidAmount !== undefined && row(t('paid'), money(totals.paidAmount), good)}
      {Number(totals.balanceAmount) > 0 &&
        row(
          t('balance'),
          money(totals.balanceAmount!),
          'font-semibold text-red-700 dark:text-red-400'
        )}
    </dl>
  )
}

/**
 * The page as it is printed or saved as a PDF: a letter from the clinic. On
 * paper it takes the place of the whole screen (see globals.css).
 */
export function BillPrint({
  title,
  number,
  status,
  hospital,
  patient,
  facts,
  lines,
  totals,
  words,
  notes,
  terms,
  signature,
}: {
  title: string
  number: string
  status?: string
  hospital: Letterhead
  patient: BillPatient
  facts: [label: string, value: string | null | undefined][]
  lines: BillLine[]
  totals: BillTotals
  words?: string
  notes?: string | null
  terms?: string | null
  signature?: string
}) {
  const t = useTranslations('quotations')
  const tInvoice = useTranslations('billing.invoiceDetail')
  const { money } = useBillFormat()
  const [ready, setReady] = useState(false)
  useEffect(() => setReady(true), [])
  if (!ready) return null

  const name = `${patient.firstName} ${patient.lastName}`
  return createPortal(
    <article className="bill-print bg-white text-sm text-black">
      <header className="flex justify-between gap-8 border-b-2 border-black pb-4">
        <div className="flex gap-4">
          {hospital.logo && (
            <img src={hospital.logo} alt="" className="h-14 w-14 rounded object-contain" />
          )}
          <div>
            <p className="text-xl font-bold">{hospital.name}</p>
            <p>{[hospital.address, hospital.city].filter(Boolean).join(', ')}</p>
            <p>{[hospital.phone, hospital.email].filter(Boolean).join(' · ')}</p>
            {hospital.gstNumber && (
              <p>
                {hospital.country === 'BD' ? tInvoice('vatBin') : tInvoice('gstin')}:{' '}
                {hospital.gstNumber}
              </p>
            )}
          </div>
        </div>
        <div className="text-right">
          <p className="text-xl font-bold uppercase">{title}</p>
          <p className="font-medium">{number}</p>
          {status && <p>{status}</p>}
        </div>
      </header>

      <section className="flex justify-between gap-8 py-5">
        <div>
          <p className="text-xs uppercase">{t('for')}</p>
          <p className="font-semibold">{patient.billingName || name}</p>
          <p>
            {patient.billingName && `${name} · `}
            {patient.patientId}
          </p>
          {patient.billingTaxId && (
            <p>
              {t('taxId')}: {patient.billingTaxId}
            </p>
          )}
          <p>
            {patient.billingAddress || [patient.address, patient.city].filter(Boolean).join(', ')}
          </p>
          <p>{patient.phone}</p>
        </div>
        <dl className="space-y-1 text-right">
          {facts
            .filter(([, value]) => value)
            .map(([label, value]) => (
              <div key={label}>
                <dt className="inline">{label}: </dt>
                <dd className="inline font-medium">{value}</dd>
              </div>
            ))}
        </dl>
      </section>

      <table className="w-full border-collapse">
        <thead>
          <tr className="border-y border-black text-left">
            <th className="py-2">{t('treatment')}</th>
            <th className="py-2 text-right">{t('quantity')}</th>
            <th className="py-2 text-right">{t('price')}</th>
            <th className="py-2 text-right">{t('discount')}</th>
            <th className="py-2 text-right">{t('amount')}</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => (
            <tr key={line.id} className="break-inside-avoid border-b border-gray-300 align-top">
              <td className="py-2 pr-4">
                {line.description}
                {line.toothNumbers && ` · ${t('tooth', { teeth: line.toothNumbers })}`}
              </td>
              <td className="py-2 text-right">{line.quantity}</td>
              <td className="py-2 text-right">{money(line.unitPrice)}</td>
              <td className="py-2 text-right">
                {Number(line.discountAmount) > 0 ? `-${money(line.discountAmount!)}` : ''}
              </td>
              <td className="py-2 text-right">{money(line.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="ml-auto w-72 break-inside-avoid py-4">
        <BillTotalsList totals={totals} />
      </div>
      {words && (
        <p>
          {t('inWords')}: <strong>{words}</strong>
        </p>
      )}
      {[
        [t('notes'), notes],
        [tInvoice('terms'), terms],
      ].map(
        ([label, text]) =>
          text && (
            <section key={label} className="break-inside-avoid pt-4">
              <p className="font-semibold">{label}</p>
              <p className="whitespace-pre-line">{text}</p>
            </section>
          )
      )}
      <footer className="flex justify-between gap-16 break-inside-avoid pt-16">
        <p className="flex-1 border-t border-black pt-1">{signature || t('patientSignature')}</p>
        <p className="flex-1 border-t border-black pt-1">{t('clinicSignature')}</p>
      </footer>
    </article>,
    document.body
  )
}
