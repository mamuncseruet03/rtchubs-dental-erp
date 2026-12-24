'use client'

import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Loader2, Search } from 'lucide-react'
import { selectClass } from '@/components/schedule/types'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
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
import { calculateDiscount } from '@/lib/billing-utils'
import { cn } from '@/lib/utils'
import { useBillFormat } from './bill-parts'

export type DiscountType = 'FIXED' | 'PERCENTAGE'

/** A line of a quotation while it is being written. */
export interface QuotationLine {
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

export const newLine = (values: Partial<QuotationLine> = {}): QuotationLine => ({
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

/** A line as the API returns it, ready to be changed and sent back. */
export interface StoredLine {
  id: string
  procedureId: string | null
  planItemId: string | null
  description: string
  toothNumbers: string | null
  quantity: number
  unitPrice: string | number
  discountType: DiscountType | null
  discountValue: string | number
  taxable: boolean
}

export const lineOf = (item: StoredLine): QuotationLine => ({
  key: item.id,
  procedureId: item.procedureId,
  planItemId: item.planItemId,
  description: item.description,
  toothNumbers: item.toothNumbers ?? '',
  quantity: item.quantity,
  unitPrice: Number(item.unitPrice),
  discountType: item.discountType ?? 'FIXED',
  discountValue: Number(item.discountValue),
  taxable: item.taxable,
})

export function useCurrencySign() {
  const { currency, locale } = useBillFormat()
  return (
    new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      currencyDisplay: 'narrowSymbol',
    })
      .formatToParts(0)
      .find((part) => part.type === 'currency')?.value ?? currency
  )
}

const number = (value: string) => Math.max(0, Number.parseFloat(value) || 0)

/** Teeth, quantity, price, discount and tax of a line, and what it comes to. */
export function LineFields({
  line,
  amount,
  onChange,
}: {
  line: QuotationLine
  amount: number
  onChange: (values: Partial<QuotationLine>) => void
}) {
  const t = useTranslations('quotations')
  const tForm = useTranslations('quotations.form')
  const { money } = useBillFormat()
  const sign = useCurrencySign()
  const id = (name: string) => `quote-${line.key}-${name}`
  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="space-y-1">
          <Label htmlFor={id('teeth')}>{tForm('teeth')}</Label>
          <Input
            id={id('teeth')}
            maxLength={100}
            value={line.toothNumbers}
            onChange={(e) => onChange({ toothNumbers: e.target.value })}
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
              onChange({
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
            onChange={(e) => onChange({ unitPrice: number(e.target.value) })}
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
              onChange={(e) => onChange({ discountValue: number(e.target.value) })}
            />
            <select
              aria-label={tForm('discountKind')}
              className={cn(selectClass, 'w-16 shrink-0 px-2')}
              value={line.discountType}
              onChange={(e) => onChange({ discountType: e.target.value as DiscountType })}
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
            onCheckedChange={(checked) => onChange({ taxable: checked === true })}
          />
          <Label htmlFor={id('taxable')}>{tForm('taxable')}</Label>
        </div>
        <span className="font-semibold">{money(amount)}</span>
      </div>
    </>
  )
}

interface Procedure {
  id: string
  code: string
  name: string
  basePrice: string
}

/** Finds a treatment in the price list and sets what this patient gets. */
export function AddTreatment({
  open,
  onOpenChange,
  onAdd,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Resolves to whether it was added; if not, the window stays open. */
  onAdd: (line: QuotationLine) => Promise<boolean>
}) {
  const t = useTranslations('quotations.add')
  const tCommon = useTranslations('common')
  const { money } = useBillFormat()
  const [procedures, setProcedures] = useState<Procedure[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [search, setSearch] = useState('')
  const [line, setLine] = useState<QuotationLine | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setSearch('')
    setLine(null)
    setFailed(false)
    fetch('/api/procedures?all=true&isActive=true')
      .then(async (res) => {
        if (!res.ok) throw new Error()
        setProcedures((await res.json()).procedures)
      })
      .catch(() => setFailed(true))
  }, [open])

  const wanted = search.trim().toLowerCase()
  const matches = procedures?.filter((p) => `${p.name} ${p.code}`.toLowerCase().includes(wanted))

  const add = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!line) return
    setSaving(true)
    const added = await onAdd(line)
    setSaving(false)
    if (added) onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription>{t(line ? 'setDetails' : 'pick')}</DialogDescription>
        </DialogHeader>
        {line ? (
          <form onSubmit={add} className="space-y-4">
            <div className="flex items-center justify-between gap-4 rounded-md border p-3">
              <p className="min-w-0 wrap-break-word font-medium">{line.description}</p>
              <Button type="button" variant="outline" size="sm" onClick={() => setLine(null)}>
                {t('other')}
              </Button>
            </div>
            <LineFields
              line={line}
              amount={
                calculateDiscount(
                  line.quantity * line.unitPrice,
                  line.discountType,
                  line.discountValue
                ).afterDiscount
              }
              onChange={(values) => setLine({ ...line, ...values })}
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                {tCommon('actions.cancel')}
              </Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {t('title')}
              </Button>
            </DialogFooter>
          </form>
        ) : (
          <div className="space-y-3">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="search"
                autoFocus
                className="pl-9"
                aria-label={t('search')}
                placeholder={t('search')}
                maxLength={190}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            {failed && (
              <p role="alert" className="text-sm text-destructive">
                {t('failed')}
              </p>
            )}
            {!failed && !matches && <Loader2 className="mx-auto h-5 w-5 animate-spin" />}
            {matches && (
              <ul className="grid max-h-[45vh] gap-1 overflow-y-auto sm:grid-cols-2">
                {matches.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      className="h-full w-full rounded-md p-3 text-left hover:bg-muted focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                      onClick={() =>
                        setLine(
                          newLine({
                            procedureId: p.id,
                            description: p.name,
                            unitPrice: Number(p.basePrice),
                          })
                        )
                      }
                    >
                      <span className="block font-medium">{p.name}</span>
                      <span className="flex justify-between gap-2 text-sm">
                        <span className="text-muted-foreground">{p.code}</span>
                        <span className="font-medium text-primary">{money(p.basePrice)}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {matches?.length === 0 && (
              <p className="text-center text-sm text-muted-foreground">{t('none')}</p>
            )}
            {search.trim() && (
              <Button
                type="button"
                variant="outline"
                className="h-auto w-full whitespace-normal"
                onClick={() => setLine(newLine({ description: search.trim() }))}
              >
                {t('own', { name: search.trim() })}
              </Button>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
