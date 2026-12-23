import { describe, expect, it } from 'vitest'
import { isExpired, phoneKey, quotationSchema, quotationTotals } from '@/lib/quotation'

const line = (unitPrice: number, more = {}) => ({
  quantity: 1,
  unitPrice,
  discountType: 'FIXED' as const,
  discountValue: 0,
  taxable: true,
  ...more,
})
const none = { discountType: 'FIXED' as const, discountValue: 0 }

describe('quotation totals', () => {
  it('takes a discount off its own line', () => {
    const totals = quotationTotals(
      [line(30, { discountValue: 1, taxable: false }), line(45, { taxable: false })],
      none,
      { country: 'BD', vatRate: 15 }
    )
    expect(totals.lines.map((l) => l.amount)).toEqual([29, 45])
    expect(totals).toMatchObject({ subtotal: 75, discountAmount: 1, taxAmount: 0, totalAmount: 74 })
  })

  it('takes the one on the whole off what the lines leave, before tax', () => {
    const totals = quotationTotals(
      [line(100, { quantity: 2, discountType: 'PERCENTAGE', discountValue: 50 })],
      { discountType: 'PERCENTAGE', discountValue: 10 },
      { country: 'BD', vatRate: 10 }
    )
    expect(totals).toMatchObject({ subtotal: 200, discountAmount: 110, taxAmount: 9 })
    expect(totals.totalAmount).toBe(99)
  })

  it('never goes below nothing', () => {
    expect(quotationTotals([line(30, { discountValue: 500 })], none).totalAmount).toBe(0)
  })
})

it('expires after its last day, unless it was answered', () => {
  const q = { status: 'SENT', validUntil: new Date('2026-12-23T00:00:00Z') }
  expect(isExpired(q, '2026-12-23')).toBe(false)
  expect(isExpired(q, '2026-12-24')).toBe(true)
  expect(isExpired({ ...q, status: 'ACCEPTED' }, '2026-12-24')).toBe(false)
  expect(isExpired({ ...q, validUntil: null }, '2026-12-24')).toBe(false)
})

it('knows a phone number by its last four digits', () => {
  expect(phoneKey('+1 (212) 555-0007')).toBe('0007')
  expect(phoneKey(null)).toBe('')
})

it('refuses an empty quotation and an end before the start', () => {
  const q = {
    patientId: 'p1',
    validFrom: '2026-12-23',
    items: [{ description: 'Crown', quantity: 1, unitPrice: 5 }],
  }
  expect(quotationSchema.safeParse(q).success).toBe(true)
  expect(quotationSchema.safeParse({ ...q, items: [] }).success).toBe(false)
  expect(quotationSchema.safeParse({ ...q, validUntil: '2026-12-22' }).success).toBe(false)
})
