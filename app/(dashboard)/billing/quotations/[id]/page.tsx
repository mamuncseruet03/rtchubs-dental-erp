'use client'

import { use, useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import {
  ArrowLeft,
  Check,
  Copy,
  Edit,
  MoreHorizontal,
  PenLine,
  Plus,
  Printer,
  Receipt,
  Share2,
  Trash2,
  Wallet,
  X,
  XCircle,
} from 'lucide-react'
import {
  BillCard,
  BillLines,
  BillPrint,
  BillTotalsList,
  Facts,
  Rows,
  useBillFormat,
  type BillLine,
  type BillPatient,
  type BillTotals,
  type Letterhead,
} from '@/components/billing/bill-parts'
import { CollectDialog } from '@/components/billing/collect-dialog'
import {
  AddTreatment,
  lineOf,
  type QuotationLine,
  type StoredLine,
} from '@/components/billing/quotation-lines'
import { QuotationStatus } from '@/components/billing/quotation-status'
import { AnswerForm, type Answer } from '@/components/billing/sign-fields'
import { Button } from '@/components/ui/button'
import { useConfirmDialog } from '@/components/ui/confirm-dialog'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Progress } from '@/components/ui/progress'
import { Skeleton } from '@/components/ui/skeleton'
import { useToast } from '@/hooks/use-toast'
import { numberToWords } from '@/lib/billing-utils'

interface Quotation {
  id: string
  quotationNo: string
  version: number
  versions: { id: string; version: number; status: string }[]
  status: string
  expired: boolean
  validFrom: string
  validUntil: string | null
  createdAt: string
  subtotal: string
  discountType: 'FIXED' | 'PERCENTAGE' | null
  discountValue: string
  discountAmount: string
  taxComponents: BillTotals['tax'] | null
  totalAmount: string
  patientNotes: string | null
  internalNotes: string | null
  answeredAt: string | null
  answeredVia: string | null
  signedBy: string | null
  signedRelation: string | null
  rejectionReason: string | null
  createdBy: { name: string } | null
  treatmentPlan: { id: string; planNumber: string; title: string } | null
  hospital: Letterhead
  patient: BillPatient
  items: (BillLine & StoredLine)[]
  invoices: {
    id: string
    invoiceNo: string
    paidAmount: string
    balanceAmount: string
    payments: {
      id: string
      amount: string
      refundAmount: string | null
      paymentMethod: string
      paymentDate: string
    }[]
  }[]
}

type Window = 'accept' | 'reject' | 'signature' | 'share' | 'collect' | 'add' | null

export default function QuotationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const router = useRouter()
  const t = useTranslations('quotations')
  const tSign = useTranslations('quotations.sign')
  const tMethods = useTranslations('billing.paymentMethods')
  const { toast } = useToast()
  const { confirm, ConfirmDialogComponent } = useConfirmDialog()
  const { money, day, formatDate, formatDateTime, currency, locale } = useBillFormat()
  const [quotation, setQuotation] = useState<Quotation | null>(null)
  const [failed, setFailed] = useState(false)
  const [open, setOpen] = useState<Window>(null)
  const [link, setLink] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const res = await fetch(`/api/quotations/${id}`).catch(() => null)
    if (res?.ok) setQuotation(await res.json())
    else setFailed(true)
  }, [id])
  useEffect(() => {
    load()
  }, [load])

  const send = useCallback(
    async (method: string, body?: object, path = '') => {
      setBusy(true)
      try {
        const res = await fetch(`/api/quotations/${id}${path}`, {
          method,
          headers: { 'Content-Type': 'application/json' },
          body: body && JSON.stringify(body),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(data.error || t('failed'))
        return data
      } catch (err) {
        toast({
          variant: 'destructive',
          title: err instanceof Error ? err.message : t('failed'),
        })
        return null
      } finally {
        setBusy(false)
      }
    },
    [id, t, toast]
  )

  if (failed && !quotation) {
    return (
      <div className="space-y-4">
        <p>{t('loadFailed')}</p>
        <Button asChild variant="outline">
          <Link href="/billing/quotations">{t('back')}</Link>
        </Button>
      </div>
    )
  }
  if (!quotation) return <Skeleton className="h-96" />

  const { patient, status } = quotation
  const patientName = `${patient.firstName} ${patient.lastName}`
  const isOpen = ['DRAFT', 'SENT'].includes(status)
  const invoice = quotation.invoices[0]
  const total = Number(quotation.totalAmount)
  const paid = invoice ? Number(invoice.paidAmount) : 0
  const due = invoice ? Number(invoice.balanceAmount) : total
  const totals: BillTotals = {
    subtotal: quotation.subtotal,
    discountAmount: quotation.discountAmount,
    tax: quotation.taxComponents ?? [],
    totalAmount: quotation.totalAmount,
  }
  const signature =
    quotation.signedBy && quotation.answeredAt
      ? tSign('signedLine', {
          name: quotation.signedBy,
          date: formatDateTime(quotation.answeredAt),
        })
      : undefined

  const share = async () => {
    const data = await send('PATCH', { action: 'share' })
    if (!data) return
    setLink(data.url)
    setOpen('share')
    load()
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link)
      toast({ title: t('share.copied') })
    } catch {
      toast({ variant: 'destructive', title: t('share.copyFailed') })
    }
  }
  const answer = async (body: Answer) => {
    if (await send('PATCH', body)) {
      setOpen(null)
      load()
    }
  }
  /** Stores the draft again with these lines; the rest stays as it is. */
  const saveLines = async (items: StoredLine[], added?: QuotationLine) => {
    const lines = [...items.map(lineOf), ...(added ? [added] : [])]
    const saved = await send('PUT', {
      patientId: patient.id,
      treatmentPlanId: quotation.treatmentPlan?.id ?? null,
      validFrom: quotation.validFrom.slice(0, 10),
      validUntil: quotation.validUntil?.slice(0, 10) ?? null,
      discountType: quotation.discountType ?? 'FIXED',
      discountValue: Number(quotation.discountValue),
      patientNotes: quotation.patientNotes,
      internalNotes: quotation.internalNotes,
      items: lines.map(({ key: _key, ...line }) => line),
    })
    if (saved) await load()
    return !!saved
  }
  const makeInvoice = async () => {
    const data = await send('POST', undefined, '/invoice')
    if (data) router.push(`/billing/invoices/${data.id}`)
  }
  const newVersion = async () => {
    const ok = await confirm({
      title: t('version.title'),
      description: t('version.description'),
      confirmLabel: t('version.confirm'),
    })
    const data = ok && (await send('PATCH', { action: 'version' }))
    if (data) router.push(`/billing/quotations/${data.id}/edit`)
  }
  const cancel = async () => {
    const ok = await confirm({
      title: t('cancel.title'),
      description: t('cancel.description'),
      confirmLabel: t('cancel.confirm'),
    })
    if (ok && (await send('PATCH', { action: 'cancel' }))) load()
  }
  const remove = async () => {
    const ok = await confirm({
      title: t('delete.title'),
      description: t('delete.description'),
      confirmLabel: t('delete.confirm'),
    })
    if (ok && (await send('DELETE'))) router.push('/billing/quotations')
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/billing/quotations"
          className="mb-3 inline-flex items-center gap-2 text-sm hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          {t('title')}
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-3xl font-bold tracking-tight">{quotation.quotationNo}</h1>
              <span className="text-muted-foreground">v{quotation.version}</span>
              <QuotationStatus status={status} expired={quotation.expired} />
            </div>
            <Link href={`/patients/${patient.id}`} className="text-primary hover:underline">
              {patientName}
            </Link>
          </div>
          <div className="flex flex-wrap gap-2">
            {status !== 'CANCELLED' && (
              <Button variant="outline" onClick={share} disabled={busy}>
                <Share2 className="mr-2 h-4 w-4" />
                {t('share.button')}
              </Button>
            )}
            {signature && (
              <Button variant="outline" onClick={() => setOpen('signature')}>
                <PenLine className="mr-2 h-4 w-4" />
                {tSign('view')}
              </Button>
            )}
            {isOpen && (
              <>
                <Button variant="outline" onClick={() => setOpen('reject')} disabled={busy}>
                  <X className="mr-2 h-4 w-4" />
                  {tSign('reject')}
                </Button>
                <Button onClick={() => setOpen('accept')} disabled={busy || quotation.expired}>
                  <Check className="mr-2 h-4 w-4" />
                  {tSign('accept')}
                </Button>
              </>
            )}
            {status === 'ACCEPTED' &&
              (invoice ? (
                <Button asChild>
                  <Link href={`/billing/invoices/${invoice.id}`}>
                    <Receipt className="mr-2 h-4 w-4" />
                    {t('openInvoice')}
                  </Link>
                </Button>
              ) : (
                <Button onClick={makeInvoice} disabled={busy}>
                  <Receipt className="mr-2 h-4 w-4" />
                  {t('makeInvoice')}
                </Button>
              ))}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" aria-label={t('more')}>
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => window.print()}>
                  <Printer className="mr-2 h-4 w-4" />
                  {t('print')}
                </DropdownMenuItem>
                {status === 'DRAFT' && (
                  <DropdownMenuItem asChild>
                    <Link href={`/billing/quotations/${id}/edit`}>
                      <Edit className="mr-2 h-4 w-4" />
                      {t('edit')}
                    </Link>
                  </DropdownMenuItem>
                )}
                {status !== 'DRAFT' &&
                  !invoice &&
                  quotation.version === quotation.versions[0]?.version && (
                    <DropdownMenuItem onClick={newVersion}>
                      <Copy className="mr-2 h-4 w-4" />
                      {t('version.button')}
                    </DropdownMenuItem>
                  )}
                {status !== 'CANCELLED' && !invoice && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      className="text-destructive"
                      onClick={status === 'DRAFT' ? remove : cancel}
                    >
                      {status === 'DRAFT' ? (
                        <Trash2 className="mr-2 h-4 w-4" />
                      ) : (
                        <XCircle className="mr-2 h-4 w-4" />
                      )}
                      {t(status === 'DRAFT' ? 'delete.confirm' : 'cancel.confirm')}
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <BillCard title={t('about')}>
            <Facts
              facts={[
                [t('validFrom'), day(quotation.validFrom)],
                [
                  t('validUntil'),
                  quotation.validUntil ? day(quotation.validUntil) : t('noEndDate'),
                ],
                [
                  t('patientNotes'),
                  quotation.patientNotes && (
                    <span className="whitespace-pre-line">{quotation.patientNotes}</span>
                  ),
                ],
                [
                  t('internalNotes'),
                  quotation.internalNotes && (
                    <span className="whitespace-pre-line">{quotation.internalNotes}</span>
                  ),
                ],
                [t('rejectionReason'), quotation.rejectionReason],
              ]}
            />
          </BillCard>
          <BillCard
            title={t('treatments')}
            action={
              status === 'DRAFT' && (
                <Button size="sm" variant="secondary" onClick={() => setOpen('add')}>
                  <Plus className="mr-2 h-4 w-4" />
                  {t('add.title')}
                </Button>
              )
            }
          >
            <BillLines
              lines={quotation.items}
              subtotal={quotation.subtotal}
              // A quotation always has at least one line.
              action={
                status === 'DRAFT' && quotation.items.length > 1
                  ? (line) => (
                      <Button
                        variant="ghost"
                        size="icon"
                        disabled={busy}
                        aria-label={t('removeLine', { name: line.description })}
                        onClick={() =>
                          saveLines(quotation.items.filter((item) => item.id !== line.id))
                        }
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    )
                  : undefined
              }
            />
          </BillCard>
        </div>

        <div className="space-y-6">
          {status === 'ACCEPTED' && (
            <BillCard
              title={t('payments')}
              action={
                due > 0 && (
                  <Button size="sm" variant="secondary" onClick={() => setOpen('collect')}>
                    <Wallet className="mr-2 h-4 w-4" />
                    {t('collect.button')}
                  </Button>
                )
              }
            >
              <div className="flex items-baseline justify-between">
                <p>
                  <span className="text-xl font-semibold">{money(paid)}</span>{' '}
                  <span className="text-sm text-muted-foreground">/ {money(total)}</span>
                </p>
                <span className="text-sm text-muted-foreground">
                  {total > 0 ? Math.floor((paid / total) * 100) : 100}%
                </span>
              </div>
              <Progress
                className="my-3 h-2"
                aria-label={t('payments')}
                value={total > 0 ? Math.min(100, (paid / total) * 100) : 100}
              />
              <Rows rows={[[t('pending'), <strong key="due">{money(due)}</strong>]]} />
              <div className="mt-4 border-t pt-4">
                {invoice?.payments.length ? (
                  <ul className="space-y-2 text-sm">
                    {invoice.payments.map((payment) => (
                      <li key={payment.id} className="flex justify-between gap-4">
                        <span className="text-muted-foreground">
                          {formatDate(payment.paymentDate)} ·{' '}
                          {tMethods.has(payment.paymentMethod)
                            ? tMethods(payment.paymentMethod)
                            : payment.paymentMethod}
                          {Number(payment.refundAmount) > 0 &&
                            ` · ${t('refunded', { amount: money(payment.refundAmount!) })}`}
                        </span>
                        <span className="font-medium">{money(payment.amount)}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-center text-sm text-muted-foreground">{t('noPayments')}</p>
                )}
              </div>
            </BillCard>
          )}
          <BillCard title={t('total')}>
            <BillTotalsList totals={totals} />
          </BillCard>
          <BillCard title={t('details')}>
            <Rows
              rows={[
                [t('number'), quotation.quotationNo],
                [t('versionLabel'), `v${quotation.version}`],
                [t('createdBy'), quotation.createdBy?.name],
                [t('date'), formatDate(quotation.createdAt)],
                [
                  t('plan'),
                  quotation.treatmentPlan && (
                    <Link
                      className="text-primary hover:underline"
                      href={`/treatments/plans/${quotation.treatmentPlan.id}`}
                    >
                      {quotation.treatmentPlan.planNumber}
                    </Link>
                  ),
                ],
                [
                  t('invoice'),
                  invoice && (
                    <Link
                      className="text-primary hover:underline"
                      href={`/billing/invoices/${invoice.id}`}
                    >
                      {invoice.invoiceNo}
                    </Link>
                  ),
                ],
                [
                  t('otherVersions'),
                  quotation.versions.length > 1 && (
                    <span className="flex justify-end gap-2">
                      {quotation.versions
                        .filter((v) => v.id !== id)
                        .map((v) => (
                          <Link
                            key={v.id}
                            className="text-primary hover:underline"
                            href={`/billing/quotations/${v.id}`}
                          >
                            v{v.version}
                          </Link>
                        ))}
                    </span>
                  ),
                ],
              ]}
            />
          </BillCard>
        </div>
      </div>

      <Dialog
        open={open === 'accept' || open === 'reject'}
        onOpenChange={(next) => !next && setOpen(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{tSign(open === 'reject' ? 'rejectTitle' : 'acceptTitle')}</DialogTitle>
            <DialogDescription>
              {quotation.quotationNo} · {money(total)}
            </DialogDescription>
          </DialogHeader>
          <AnswerForm
            accept={open !== 'reject'}
            patientName={patientName}
            total={money(total)}
            saving={busy}
            onAnswer={answer}
          />
        </DialogContent>
      </Dialog>

      <Dialog open={open === 'signature'} onOpenChange={(next) => !next && setOpen(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{tSign('title')}</DialogTitle>
            <DialogDescription>{quotation.quotationNo}</DialogDescription>
          </DialogHeader>
          <Rows
            rows={[
              [tSign('signedBy'), quotation.signedBy],
              [
                tSign('relation'),
                quotation.signedRelation && tSign(`relations.${quotation.signedRelation}`),
              ],
              [tSign('signedOn'), quotation.answeredAt && formatDateTime(quotation.answeredAt)],
              [tSign('method'), quotation.answeredVia && tSign(`via.${quotation.answeredVia}`)],
            ]}
          />
        </DialogContent>
      </Dialog>

      <Dialog open={open === 'share'} onOpenChange={(next) => !next && setOpen(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('share.button')}</DialogTitle>
            <DialogDescription>{t('share.description')}</DialogDescription>
          </DialogHeader>
          <div className="flex gap-2">
            <Input
              readOnly
              aria-label={t('share.link')}
              value={link}
              onFocus={(e) => e.target.select()}
            />
            <Button onClick={copy}>
              <Copy className="mr-2 h-4 w-4" />
              {t('share.copy')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <AddTreatment
        open={open === 'add'}
        onOpenChange={(next) => setOpen(next ? 'add' : null)}
        onAdd={(line) => saveLines(quotation.items, line)}
      />
      <CollectDialog
        open={open === 'collect'}
        onOpenChange={(next) => setOpen(next ? 'collect' : null)}
        number={quotation.quotationNo}
        due={due}
        invoice={async () => {
          if (invoice) return invoice.id
          const res = await fetch(`/api/quotations/${id}/invoice`, { method: 'POST' })
          const data = await res.json().catch(() => ({}))
          if (!res.ok) throw new Error(data.error || t('failed'))
          return data.id
        }}
        onDone={load}
      />
      {ConfirmDialogComponent}

      <BillPrint
        title={t('one')}
        number={`${quotation.quotationNo} · v${quotation.version}`}
        status={t(`status.${status}`)}
        hospital={quotation.hospital}
        patient={patient}
        facts={[
          [t('date'), formatDate(quotation.createdAt)],
          [t('validFrom'), day(quotation.validFrom)],
          [t('validUntil'), quotation.validUntil && day(quotation.validUntil)],
        ]}
        lines={quotation.items}
        totals={totals}
        words={numberToWords(total, { currency, locale })}
        notes={quotation.patientNotes}
        signature={signature}
      />
    </div>
  )
}
