'use client'

import { useState, useEffect, use } from 'react'
import { useTranslations } from 'next-intl'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'
import {
  AlertCircle,
  ArrowLeft,
  CreditCard,
  Edit,
  Loader2,
  Mail,
  MoreHorizontal,
  Printer,
  Share2,
} from 'lucide-react'
import {
  BillCard,
  BillLines,
  BillPrint,
  BillTotalsList,
  Facts,
  Rows,
  type Letterhead,
} from '@/components/billing/bill-parts'
import { CollectDialog } from '@/components/billing/collect-dialog'
import { PaymentCheckout } from '@/components/billing/payment-checkout'
import { useClinicFormatters } from '@/components/i18n/clinic-locale-provider'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Skeleton } from '@/components/ui/skeleton'
import { useToast } from '@/hooks/use-toast'
import {
  getDueDays,
  invoiceStatusConfig,
  numberToWords,
  paymentStatusConfig,
} from '@/lib/billing-utils'

interface Invoice {
  id: string
  invoiceNo: string
  createdAt: string
  dueDate: string | null
  subtotal: string | number
  discountType: string
  discountValue: string | number
  discountAmount: string | number
  taxableAmount: string | number
  cgstRate: string | number
  cgstAmount: string | number
  sgstRate: string | number
  sgstAmount: string | number
  taxComponents?: Array<{ code: string; label: string; rate: number; amount: number }> | null
  taxAmount?: string | number
  totalAmount: string | number
  paidAmount: string | number
  balanceAmount: string | number
  status: string
  notes: string | null
  termsAndConditions: string | null
  hospital?: Letterhead | null
  createdBy?: { name: string } | null
  quotation?: {
    id: string
    quotationNo: string
    treatmentPlan: { id: string; planNumber: string } | null
  } | null
  patient: {
    id: string
    patientId: string
    firstName: string
    lastName: string
    phone: string
    email: string | null
    address: string | null
    city: string | null
    state: string | null
    pincode: string | null
    billingName?: string | null
    billingTaxId?: string | null
    billingEmail?: string | null
    billingAddress?: string | null
  }
  items: Array<{
    id: string
    description: string
    quantity: number
    unitPrice: string | number
    amount: string | number
    taxable: boolean
    treatment: {
      id: string
      treatmentNo: string
      toothNumbers: string | null
      procedure: {
        id: string
        name: string
        code: string
        category: string
      }
      doctor: {
        id: string
        firstName: string
        lastName: string
      }
    } | null
  }>
  payments: Array<{
    id: string
    paymentNo: string
    amount: string | number
    paymentMethod: string
    paymentDate: string
    status: string
    transactionId: string | null
    notes: string | null
    refundAmount: string | number | null
    refundDate: string | null
  }>
  insuranceClaim: {
    id: string
    claimNumber: string
    status: string
    approvedAmount: string | number | null
  } | null
}

export default function InvoiceDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const searchParams = useSearchParams()
  const showPaymentDialog = searchParams.get('action') === 'payment'

  const t = useTranslations('billing.invoiceDetail')
  const tStatus = useTranslations('billing.status')
  const tMethods = useTranslations('billing.paymentMethods')
  const tQuote = useTranslations('quotations')
  const { toast } = useToast()
  const { formatDate, formatCurrency: fc, currency, locale } = useClinicFormatters()
  const formatCurrency = (amount: Parameters<typeof fc>[0]) =>
    fc(amount, { minimumFractionDigits: 2 })

  const [loading, setLoading] = useState(true)
  const [invoice, setInvoice] = useState<Invoice | null>(null)
  const [error, setError] = useState('')

  const [paymentDialogOpen, setPaymentDialogOpen] = useState(showPaymentDialog)
  const [emailing, setEmailing] = useState(false)

  // Payment link state
  const [linkLoading, setLinkLoading] = useState(false)
  const [linkCopied, setLinkCopied] = useState(false)

  const fetchInvoice = async () => {
    try {
      setLoading(true)
      const response = await fetch(`/api/invoices/${id}`)
      if (!response.ok) throw new Error('Failed to fetch invoice')
      const data = await response.json()
      setInvoice(data)
    } catch (error) {
      console.error('Error fetching invoice:', error)
      setError(t('errLoad'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchInvoice()
  }, [id])

  const sendEmail = async () => {
    setEmailing(true)
    try {
      const res = await fetch(`/api/invoices/${id}/email`, { method: 'POST' })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || tQuote('failed'))
      toast({ title: tQuote('email.sent') })
    } catch (err) {
      toast({
        variant: 'destructive',
        title: err instanceof Error ? err.message : tQuote('failed'),
      })
    } finally {
      setEmailing(false)
    }
  }

  const handleSharePaymentLink = async () => {
    try {
      setLinkLoading(true)
      const res = await fetch('/api/payments/link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ invoiceId: id }),
      })
      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error || 'Failed to generate link')
      }
      const data = await res.json()
      await navigator.clipboard.writeText(data.link.url)
      setLinkCopied(true)
      setTimeout(() => setLinkCopied(false), 3000)
    } catch (err: any) {
      setError(err.message)
    } finally {
      setLinkLoading(false)
    }
  }

  const getStatusBadge = (status: string) => {
    const config = invoiceStatusConfig[status as keyof typeof invoiceStatusConfig] || {
      label: status,
      color: 'text-muted-foreground',
      bgColor: 'bg-muted',
    }
    const label = tStatus.has(status) ? tStatus(status) : config.label
    return <Badge className={`${config.bgColor} ${config.color} border-0`}>{label}</Badge>
  }

  if (loading && !invoice) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-64" />
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2 space-y-6">
            <Skeleton className="h-64" />
            <Skeleton className="h-96" />
          </div>
          <Skeleton className="h-96" />
        </div>
      </div>
    )
  }

  if (!invoice) {
    return (
      <div className="flex flex-col items-center justify-center h-96">
        <AlertCircle className="h-12 w-12 text-muted-foreground mb-4" />
        <p className="text-lg text-muted-foreground">{t('notFound')}</p>
        <Link href="/billing/invoices">
          <Button variant="outline" className="mt-4">
            {t('backToInvoices')}
          </Button>
        </Link>
      </div>
    )
  }

  const dueDays = getDueDays(invoice.dueDate)

  const { patient, quotation } = invoice
  const patientName = `${patient.firstName} ${patient.lastName}`
  const plan = quotation?.treatmentPlan
  const payable = ['PENDING', 'PARTIALLY_PAID', 'OVERDUE'].includes(invoice.status)
  const lines = invoice.items.map((item) => ({
    ...item,
    toothNumbers: item.treatment?.toothNumbers,
    detail: item.treatment
      ? [
          item.treatment.treatmentNo,
          item.treatment.doctor &&
            `Dr. ${item.treatment.doctor.firstName} ${item.treatment.doctor.lastName}`,
        ]
          .filter(Boolean)
          .join(' · ')
      : undefined,
  }))
  const totals = {
    subtotal: invoice.subtotal,
    discountAmount: invoice.discountAmount,
    tax: invoice.taxComponents?.length
      ? invoice.taxComponents
      : (['CGST', 'SGST'] as const).map((code) => ({
          code,
          label: code,
          rate: Number(code === 'CGST' ? invoice.cgstRate : invoice.sgstRate),
          amount: Number(code === 'CGST' ? invoice.cgstAmount : invoice.sgstAmount),
        })),
    totalAmount: invoice.totalAmount,
    paidAmount: invoice.paidAmount,
    balanceAmount: invoice.balanceAmount,
  }
  const words = numberToWords(Number(invoice.totalAmount), { currency, locale })
  const quotationLink = quotation && (
    <Link href={`/billing/quotations/${quotation.id}`} className="text-primary hover:underline">
      {quotation.quotationNo}
    </Link>
  )

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/billing/invoices"
          className="mb-3 inline-flex items-center gap-2 text-sm hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          {tQuote('invoices')}
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-3xl font-bold tracking-tight">{invoice.invoiceNo}</h1>
              {getStatusBadge(invoice.status)}
            </div>
            <Link href={`/patients/${patient.id}`} className="text-primary hover:underline">
              {patientName}
            </Link>
            {/* Seller tax registration: VAT BIN for Bangladesh, GSTIN for India. */}
            {invoice.hospital?.gstNumber && (
              <p className="text-sm text-muted-foreground" data-testid="seller-tax-id">
                {invoice.hospital.country === 'BD' ? t('vatBin') : t('gstin')}:{' '}
                <span className="font-medium text-foreground">{invoice.hospital.gstNumber}</span>
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {!['DRAFT', 'CANCELLED'].includes(invoice.status) && (
              <Button variant="outline" onClick={sendEmail} disabled={emailing}>
                {emailing ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Mail className="mr-2 h-4 w-4" />
                )}
                {t('sendEmail')}
              </Button>
            )}
            {payable && (
              <>
                <PaymentCheckout
                  invoiceId={invoice.id}
                  amount={Number(invoice.balanceAmount)}
                  invoiceNo={invoice.invoiceNo}
                  patientName={patientName}
                  onSuccess={fetchInvoice}
                />
                <Button onClick={() => setPaymentDialogOpen(true)}>
                  <CreditCard className="mr-2 h-4 w-4" />
                  {t('recordPayment')}
                </Button>
              </>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" aria-label={tQuote('more')}>
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => window.print()}>
                  <Printer className="mr-2 h-4 w-4" />
                  {tQuote('print')}
                </DropdownMenuItem>
                {invoice.status === 'DRAFT' && (
                  <DropdownMenuItem asChild>
                    <Link href={`/billing/invoices/${id}/edit`}>
                      <Edit className="mr-2 h-4 w-4" />
                      {tQuote('edit')}
                    </Link>
                  </DropdownMenuItem>
                )}
                {payable && (
                  <DropdownMenuItem onClick={handleSharePaymentLink} disabled={linkLoading}>
                    <Share2 className="mr-2 h-4 w-4" />
                    {linkCopied ? t('linkCopied') : t('sharePaymentLink')}
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </div>

      {(error || linkCopied) && (
        <div
          role="status"
          className={`flex items-center gap-2 rounded-lg border px-4 py-3 ${error ? 'border-red-200 bg-red-50 text-red-700' : 'border-green-200 bg-green-50 text-green-800'}`}
        >
          {error && <AlertCircle className="h-4 w-4" />}
          {error || t('linkCopied')}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <BillCard title={tQuote('details')}>
            <Facts
              facts={[
                [t('invoiceDate'), formatDate(invoice.createdAt)],
                [t('dueDate'), invoice.dueDate && formatDate(invoice.dueDate)],
                [tQuote('billingName'), patient.billingName || patientName],
                [tQuote('taxId'), patient.billingTaxId],
                [tQuote('one'), quotationLink],
                [
                  tQuote('plan'),
                  plan && (
                    <Link
                      href={`/treatments/plans/${plan.id}`}
                      className="text-primary hover:underline"
                    >
                      {plan.planNumber}
                    </Link>
                  ),
                ],
                [tQuote('phone'), patient.phone],
                [tQuote('emailLabel'), patient.billingEmail || patient.email],
                [
                  tQuote('address'),
                  patient.billingAddress ||
                    [patient.address, patient.city, patient.state, patient.pincode]
                      .filter(Boolean)
                      .join(', '),
                ],
              ]}
            />
          </BillCard>
          <BillCard title={t('items')}>
            <BillLines lines={lines} subtotal={invoice.subtotal} />
          </BillCard>
          <BillCard title={tQuote('received')}>
            {invoice.payments.length === 0 ? (
              <p className="text-muted-foreground">{tQuote('noneReceived')}</p>
            ) : (
              <ul className="divide-y">
                {invoice.payments.map((payment) => (
                  <li
                    key={payment.id}
                    className="flex items-start justify-between gap-4 py-3 first:pt-0 last:pb-0"
                  >
                    <div>
                      <p className="font-medium">{formatCurrency(payment.amount)}</p>
                      <p className="text-sm text-muted-foreground">
                        {formatDate(payment.paymentDate)} ·{' '}
                        {tMethods.has(payment.paymentMethod)
                          ? tMethods(payment.paymentMethod)
                          : payment.paymentMethod}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {payment.paymentNo}
                        {payment.transactionId && ` · ${t('txn', { id: payment.transactionId })}`}
                      </p>
                    </div>
                    <Badge
                      className={`border-0 ${paymentStatusConfig[payment.status as keyof typeof paymentStatusConfig]?.bgColor ?? 'bg-muted'} ${paymentStatusConfig[payment.status as keyof typeof paymentStatusConfig]?.color ?? 'text-muted-foreground'}`}
                    >
                      {tQuote.has(`paymentStatus.${payment.status}`)
                        ? tQuote(`paymentStatus.${payment.status}`)
                        : payment.status}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </BillCard>
        </div>

        <div className="space-y-6">
          <BillCard title={tQuote('summary')}>
            <BillTotalsList totals={totals} />
            <p className="mt-4 border-t pt-3 text-sm text-muted-foreground">{words}</p>
          </BillCard>
          <BillCard title={t('invoiceStatus')}>
            <Rows
              rows={[
                [t('status'), getStatusBadge(invoice.status)],
                [t('invoiceDate'), formatDate(invoice.createdAt)],
                [
                  t('dueDate'),
                  invoice.dueDate && (
                    <>
                      {formatDate(invoice.dueDate)}
                      {payable && dueDays.isOverdue && (
                        <span className="block text-xs text-red-700">{dueDays.label}</span>
                      )}
                    </>
                  ),
                ],
                [tQuote('issuedBy'), invoice.createdBy?.name],
                [tQuote('one'), quotationLink],
              ]}
            />
          </BillCard>
          {invoice.insuranceClaim && (
            <BillCard title={t('insuranceClaim')}>
              <Rows
                rows={[
                  [t('claimNumber'), invoice.insuranceClaim.claimNumber],
                  [t('status'), <Badge key="status">{invoice.insuranceClaim.status}</Badge>],
                  [
                    t('approved'),
                    invoice.insuranceClaim.approvedAmount &&
                      formatCurrency(invoice.insuranceClaim.approvedAmount),
                  ],
                ]}
              />
            </BillCard>
          )}
          {(invoice.notes || invoice.termsAndConditions) && (
            <BillCard title={t('notes')}>
              <div className="space-y-4 text-sm">
                {invoice.notes && <p className="whitespace-pre-line">{invoice.notes}</p>}
                {invoice.termsAndConditions && (
                  <div>
                    <p className="text-muted-foreground">{t('terms')}</p>
                    <p className="whitespace-pre-line">{invoice.termsAndConditions}</p>
                  </div>
                )}
              </div>
            </BillCard>
          )}
        </div>
      </div>

      <CollectDialog
        open={paymentDialogOpen && payable}
        onOpenChange={setPaymentDialogOpen}
        number={invoice.invoiceNo}
        due={Number(invoice.balanceAmount)}
        invoice={async () => invoice.id}
        onDone={fetchInvoice}
      />
      {invoice.hospital && (
        <BillPrint
          title={tQuote('invoice')}
          number={invoice.invoiceNo}
          status={tStatus.has(invoice.status) ? tStatus(invoice.status) : invoice.status}
          hospital={invoice.hospital}
          patient={patient}
          facts={[
            [t('invoiceDate'), formatDate(invoice.createdAt)],
            [t('dueDate'), invoice.dueDate && formatDate(invoice.dueDate)],
            [tQuote('one'), quotation?.quotationNo],
          ]}
          lines={lines}
          totals={totals}
          words={words}
          notes={invoice.notes}
          terms={invoice.termsAndConditions}
        />
      )}
    </div>
  )
}
