import { z } from 'zod'
import {
  calculateDiscount,
  calculateInvoiceTotals,
  gstConfig,
  type InvoiceTaxContext,
} from '@/lib/billing-utils'
import { isDate } from '@/lib/schedule'

/** Who may see and make quotations: those who may open /billing. */
export const BILLING_ROLES = ['ADMIN', 'ACCOUNTANT', 'RECEPTIONIST']

export const QUOTATION_STATUSES = ['DRAFT', 'SENT', 'ACCEPTED', 'REJECTED', 'CANCELLED'] as const
export const SIGNER_RELATIONS = ['PATIENT', 'PARENT', 'GUARDIAN', 'OTHER'] as const

/** What a quotation or an invoice shows of the clinic. */
export const CLINIC_LETTERHEAD = {
  name: true,
  country: true,
  gstNumber: true,
  logo: true,
  address: true,
  city: true,
  phone: true,
  email: true,
} as const

const money = z.number().min(0).max(99_999_999)
const discountType = z.enum(['PERCENTAGE', 'FIXED'])
const text = (max: number) => z.string().trim().max(max).nullish()

export const quotationSchema = z
  .object({
    patientId: z.string().min(1),
    treatmentPlanId: z.string().nullish(),
    validFrom: z.string().refine(isDate),
    validUntil: z.string().refine(isDate).nullish(),
    discountType: discountType.default('FIXED'),
    discountValue: money.default(0),
    patientNotes: text(5_000),
    internalNotes: text(5_000),
    items: z
      .array(
        z.object({
          procedureId: z.string().nullish(),
          planItemId: z.string().nullish(),
          description: z.string().trim().min(1).max(190),
          toothNumbers: text(100),
          quantity: z.number().int().min(1).max(999),
          unitPrice: money,
          discountType: discountType.default('FIXED'),
          discountValue: money.default(0),
          taxable: z.boolean().default(true),
        })
      )
      .min(1)
      .max(100),
  })
  .refine((q) => !q.validUntil || q.validUntil >= q.validFrom)

export type QuotationInput = z.infer<typeof quotationSchema>

type Line = Pick<
  QuotationInput['items'][number],
  'quantity' | 'unitPrice' | 'discountType' | 'discountValue' | 'taxable'
>

/**
 * What a quotation comes to. The lines' discounts and the one on the whole are
 * taken off together, as one amount: that is how an invoice holds a discount,
 * so the invoice made from a quotation always comes to the same total.
 */
export function quotationTotals(
  items: Line[],
  discount: Pick<QuotationInput, 'discountType' | 'discountValue'>,
  tax?: InvoiceTaxContext
) {
  const lines = items.map((item) => {
    const { discountAmount, afterDiscount } = calculateDiscount(
      item.quantity * item.unitPrice,
      item.discountType,
      item.discountValue
    )
    return { discountAmount, amount: afterDiscount }
  })
  const onLines = lines.reduce((sum, line) => sum + line.discountAmount, 0)
  const net = lines.reduce((sum, line) => sum + line.amount, 0)
  const onWhole = calculateDiscount(net, discount.discountType, discount.discountValue)
  return {
    lines,
    ...calculateInvoiceTotals(
      items,
      'FIXED',
      Math.round((onLines + onWhole.discountAmount) * 100) / 100,
      gstConfig.cgstRate,
      gstConfig.sgstRate,
      tax
    ),
  }
}

/** Past its last day without an answer. `today` is the clinic's date. */
export const isExpired = (
  q: { status: string; validUntil: Date | string | null },
  today: string
): boolean =>
  ['DRAFT', 'SENT'].includes(q.status) &&
  !!q.validUntil &&
  (typeof q.validUntil === 'string' ? q.validUntil : q.validUntil.toISOString()).slice(0, 10) <
    today

/** The last four digits of a phone number, which open the patient's page. */
export const phoneKey = (phone: string | null | undefined) =>
  (phone ?? '').replace(/\D/g, '').slice(-4)
