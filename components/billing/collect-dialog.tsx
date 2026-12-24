'use client'

import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { selectClass } from '@/components/schedule/types'
import { useBillFormat } from './bill-parts'

const METHODS = ['CASH', 'CARD', 'UPI', 'BANK_TRANSFER', 'CHEQUE']
const SHARES = [100, 50, 25]
const shareOf = (due: number, percent: number) => Math.round(due * percent) / 100
const today = () => {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

/** Records money received for an invoice, or for a quotation's invoice. */
export function CollectDialog({
  open,
  onOpenChange,
  number,
  due,
  invoice,
  onDone,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  number: string
  due: number
  /** The id of the invoice to pay, made at this point if need be. */
  invoice: () => Promise<string>
  onDone: () => void
}) {
  const t = useTranslations('quotations.collect')
  const tInvoice = useTranslations('billing.invoiceDetail')
  const tMethods = useTranslations('billing.paymentMethods')
  const tCommon = useTranslations('common')
  const { money } = useBillFormat()
  const [amount, setAmount] = useState('')
  const [paymentMethod, setMethod] = useState('CASH')
  const [paymentDate, setDate] = useState(today)
  const [transactionId, setReference] = useState('')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) return
    setAmount(String(due))
    setReference('')
    setNotes('')
    setError('')
  }, [open, due])

  const value = Number(amount)
  const valid = value > 0 && value <= due

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!valid) return
    setSaving(true)
    setError('')
    try {
      const res = await fetch(`/api/invoices/${await invoice()}/payments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: value,
          paymentMethod,
          paymentDate,
          transactionId: transactionId || undefined,
          notes: notes || undefined,
        }),
      })
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || t('failed'))
      onOpenChange(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('failed'))
    } finally {
      setSaving(false)
      // Even when it failed: the invoice may have been made.
      onDone()
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{tInvoice('recordPayment')}</DialogTitle>
          <DialogDescription>{t('description', { number, amount: money(due) })}</DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="collect-amount">{tInvoice('amount')}</Label>
            <Input
              id="collect-amount"
              type="number"
              min="0.01"
              max={due}
              step="0.01"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
            <div className="flex flex-wrap gap-2">
              {SHARES.map((percent) => (
                <Button
                  key={percent}
                  type="button"
                  size="sm"
                  variant={value === shareOf(due, percent) ? 'default' : 'outline'}
                  onClick={() => setAmount(String(shareOf(due, percent)))}
                >
                  {percent === 100 ? t('full') : `${percent}%`} · {money(shareOf(due, percent))}
                </Button>
              ))}
            </div>
            <p className="text-sm text-muted-foreground" aria-live="polite">
              {value > due
                ? t('tooMuch')
                : value === due
                  ? t('settles')
                  : t('leaves', { amount: money(due - (value || 0)) })}
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="collect-method">{tInvoice('paymentMethod')}</Label>
              <select
                id="collect-method"
                className={selectClass}
                value={paymentMethod}
                onChange={(e) => setMethod(e.target.value)}
              >
                {METHODS.map((method) => (
                  <option key={method} value={method}>
                    {tMethods(method)}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="collect-date">{tInvoice('paymentDate')}</Label>
              <Input
                id="collect-date"
                type="date"
                required
                value={paymentDate}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="collect-reference">{tInvoice('transactionId')}</Label>
            <Input
              id="collect-reference"
              value={transactionId}
              onChange={(e) => setReference(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="collect-notes">{tInvoice('notesOptional')}</Label>
            <Textarea
              id="collect-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {tCommon('actions.cancel')}
            </Button>
            <Button type="submit" disabled={saving || !valid}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {t('submit', { amount: money(value || 0) })}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
