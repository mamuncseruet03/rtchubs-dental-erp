import { describe, it, expect } from 'vitest'
import {
  getTaxProvider,
  bangladeshVatProvider,
  BANGLADESH_VAT_DEFAULT_RATE,
  hasGst,
  usesGstRates,
} from '@/lib/tax'
import { calculateInvoiceTotals } from '@/lib/billing-utils'

describe('Bangladesh VAT provider', () => {
  it('is selected for BD clinics; IN still gets GST', () => {
    expect(getTaxProvider('BD')).toBe(bangladeshVatProvider)
    expect(getTaxProvider('bd')).toBe(bangladeshVatProvider)
    expect(getTaxProvider('IN').country).toBe('IN')
  })

  it('defaults to 15% as a single VAT component', () => {
    expect(BANGLADESH_VAT_DEFAULT_RATE).toBe(15)
    const result = bangladeshVatProvider.calculate(1000)
    expect(result.components).toEqual([{ code: 'VAT', label: 'VAT', rate: 15, amount: 150 }])
    expect(result.totalTax).toBe(150)
    expect(result.grandTotal).toBe(1150)
  })

  it('uses the clinic rate, including 0 for exempt services', () => {
    expect(bangladeshVatProvider.calculate(1000, { rates: { vatRate: 5 } }).totalTax).toBe(50)
    expect(bangladeshVatProvider.calculate(1000, { rates: { vatRate: 0 } }).totalTax).toBe(0)
  })

  it('rounds to two decimals like the GST code', () => {
    expect(bangladeshVatProvider.calculate(333.33, { rates: { vatRate: 7.5 } }).totalTax).toBe(25)
    expect(bangladeshVatProvider.calculate(99.99).totalTax).toBe(15)
  })
})

describe('calculateInvoiceTotals for a BD clinic', () => {
  const items = [{ quantity: 1, unitPrice: 1000, taxable: true }]

  it('produces one VAT line and no CGST/SGST', () => {
    const totals = calculateInvoiceTotals(items, 'FIXED', 0, 9, 9, { country: 'BD' })
    expect(totals.taxComponents.map((c) => c.code)).toEqual(['VAT'])
    expect(totals.cgstAmount).toBe(0)
    expect(totals.sgstAmount).toBe(0)
    expect(totals.totalAmount).toBe(1150)
    expect(hasGst(totals.taxComponents)).toBe(false)
  })

  it('passes the clinic VAT rate through', () => {
    const totals = calculateInvoiceTotals(items, 'FIXED', 0, 9, 9, { country: 'BD', vatRate: 10 })
    expect(totals.taxAmount).toBe(100)
  })

  it('leaves India GST unchanged', () => {
    const totals = calculateInvoiceTotals(items, 'FIXED', 0, 9, 9, { country: 'IN' })
    expect(totals.taxComponents.map((c) => c.code)).toEqual(['CGST', 'SGST'])
    expect(totals.totalAmount).toBe(1180)
    expect(hasGst(totals.taxComponents)).toBe(true)
  })
})

describe('usesGstRates', () => {
  it('keeps CGST/SGST rate columns only for GST (or unknown) breakdowns', () => {
    expect(usesGstRates([{ code: 'CGST' }, { code: 'SGST' }])).toBe(true)
    expect(usesGstRates(undefined)).toBe(true)
    expect(usesGstRates([{ code: 'VAT' }])).toBe(false)
  })
})
