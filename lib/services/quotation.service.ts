import { generateInvoiceNo } from '@/lib/billing-utils'
import { Prisma } from '@/lib/generated/prisma/client'
import { prisma } from '@/lib/prisma'
import { CLINIC_LETTERHEAD, quotationTotals, type QuotationInput } from '@/lib/quotation'
import { clinicNow, toUTCDate } from '@/lib/schedule'
import { usesGstRates, type TaxComponent } from '@/lib/tax'
import { getClinicVatRate } from '@/lib/tax/clinic-rates'

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0]

/** A refusal whose message is meant for the person asking. */
export class QuotationError extends Error {
  constructor(
    message: string,
    readonly status = 400
  ) {
    super(message)
  }
}

export async function clinicToday(hospitalId: string): Promise<string> {
  const clinic = await prisma.hospital.findUnique({
    where: { id: hospitalId },
    select: { timezone: true },
  })
  return clinicNow(clinic?.timezone ?? null).date
}

export const quotationInclude = {
  items: { orderBy: { sortOrder: 'asc' } },
  createdBy: { select: { name: true } },
  treatmentPlan: { select: { id: true, planNumber: true, title: true } },
  hospital: { select: CLINIC_LETTERHEAD },
  patient: {
    select: {
      id: true,
      patientId: true,
      firstName: true,
      lastName: true,
      phone: true,
      email: true,
      address: true,
      city: true,
      billingName: true,
      billingTaxId: true,
      billingEmail: true,
      billingAddress: true,
    },
  },
  invoices: {
    where: { status: { not: 'CANCELLED' } },
    select: {
      id: true,
      invoiceNo: true,
      status: true,
      totalAmount: true,
      paidAmount: true,
      balanceAmount: true,
      payments: {
        where: { status: { in: ['COMPLETED', 'REFUNDED'] } },
        orderBy: { paymentDate: 'desc' },
        select: {
          id: true,
          paymentNo: true,
          amount: true,
          refundAmount: true,
          paymentMethod: true,
          paymentDate: true,
        },
      },
    },
  },
} satisfies Prisma.QuotationInclude

/** Checks what the input refers to and works out the row to store. */
export async function quotationData(hospitalId: string, input: QuotationInput) {
  const ids = [...new Set(input.items.flatMap((i) => i.procedureId ?? []))]
  const [patient, clinic, plan, procedures, vatRate] = await Promise.all([
    prisma.patient.findFirst({
      where: { id: input.patientId, hospitalId },
      select: { id: true, state: true },
    }),
    prisma.hospital.findUnique({
      where: { id: hospitalId },
      select: { country: true, state: true },
    }),
    input.treatmentPlanId
      ? prisma.treatmentPlan.findFirst({
          where: { id: input.treatmentPlanId, hospitalId, patientId: input.patientId },
          select: { id: true, items: { select: { id: true } } },
        })
      : null,
    prisma.procedure.count({ where: { id: { in: ids }, hospitalId } }),
    prisma.hospital
      .findUnique({ where: { id: hospitalId }, select: { country: true } })
      .then((h) => getClinicVatRate(hospitalId, h?.country)),
  ])
  if (!patient) throw new QuotationError('Patient not found', 404)
  if (input.treatmentPlanId && !plan) throw new QuotationError('Treatment plan not found', 404)
  if (procedures !== ids.length) throw new QuotationError('Procedure not found', 404)

  const totals = quotationTotals(input.items, input, {
    country: clinic?.country,
    vatRate,
    placeOfSupply: patient.state ?? undefined,
    clinicRegion: clinic?.state ?? undefined,
  })
  const ofPlan = new Set(plan?.items.map((i) => i.id))
  return {
    data: {
      patientId: patient.id,
      treatmentPlanId: plan?.id ?? null,
      validFrom: toUTCDate(input.validFrom),
      validUntil: input.validUntil ? toUTCDate(input.validUntil) : null,
      subtotal: totals.subtotal,
      discountType: input.discountType,
      discountValue: input.discountValue,
      discountAmount: totals.discountAmount,
      taxComponents: totals.taxComponents as unknown as Prisma.InputJsonValue,
      taxAmount: totals.taxAmount,
      totalAmount: totals.totalAmount,
      patientNotes: input.patientNotes || null,
      internalNotes: input.internalNotes || null,
    },
    items: input.items.map((item, sortOrder) => ({
      ...item,
      ...totals.lines[sortOrder],
      sortOrder,
      procedureId: item.procedureId ?? null,
      planItemId: item.planItemId && ofPlan.has(item.planItemId) ? item.planItemId : null,
      toothNumbers: item.toothNumbers || null,
    })),
  }
}

/** Holds the row until the transaction ends, so two answers cannot cross. */
export async function lockQuotation(tx: Tx, id: string, hospitalId: string) {
  await tx.$queryRaw`SELECT id FROM Quotation WHERE id = ${id} FOR UPDATE`
  const quotation = await tx.quotation.findFirst({
    where: { id, hospitalId },
    include: {
      items: { orderBy: { sortOrder: 'asc' } },
      invoices: { where: { status: { not: 'CANCELLED' } }, select: { id: true, invoiceNo: true } },
    },
  })
  if (!quotation) throw new QuotationError('Quotation not found', 404)
  return quotation
}

const PAYMENT_DAYS = 30

/** The invoice of an accepted quotation: the one it has, or a new one. */
export async function invoiceQuotation(id: string, hospitalId: string, userId: string) {
  return prisma.$transaction(async (tx) => {
    const quotation = await lockQuotation(tx, id, hospitalId)
    if (quotation.invoices[0]) return { id: quotation.invoices[0].id, created: false }
    if (quotation.status !== 'ACCEPTED') {
      throw new QuotationError('Only an accepted quotation can be invoiced')
    }

    // The treatments already recorded for its plan's lines, unless billed.
    const planItems = await tx.treatmentPlanItem.findMany({
      where: {
        id: { in: quotation.items.flatMap((i) => i.planItemId ?? []) },
        treatment: { invoiceItems: { none: {} } },
      },
      select: { id: true, treatmentId: true },
    })
    const components = (quotation.taxComponents ?? []) as unknown as TaxComponent[]
    const part = (code: string) => components.find((c) => c.code === code)
    const taxed = quotation.items
      .filter((i) => i.taxable)
      .reduce((sum, i) => sum + i.quantity * Number(i.unitPrice), 0)
    const subtotal = Number(quotation.subtotal)
    const share = subtotal > 0 ? taxed / subtotal : 0

    const invoice = await tx.invoice.create({
      data: {
        hospitalId,
        invoiceNo: await generateInvoiceNo(tx),
        patientId: quotation.patientId,
        quotationId: quotation.id,
        createdById: userId,
        status: 'PENDING',
        dueDate: new Date(Date.now() + PAYMENT_DAYS * 86_400_000),
        subtotal: quotation.subtotal,
        discountType: 'FIXED',
        discountValue: quotation.discountAmount,
        discountAmount: quotation.discountAmount,
        taxableAmount: Math.round((taxed - Number(quotation.discountAmount) * share) * 100) / 100,
        cgstRate: usesGstRates(components) ? (part('CGST')?.rate ?? 0) : 0,
        sgstRate: usesGstRates(components) ? (part('SGST')?.rate ?? 0) : 0,
        cgstAmount: part('CGST')?.amount ?? 0,
        sgstAmount: part('SGST')?.amount ?? 0,
        taxComponents: components as unknown as Prisma.InputJsonValue,
        taxAmount: quotation.taxAmount,
        totalAmount: quotation.totalAmount,
        balanceAmount: quotation.totalAmount,
        notes: quotation.patientNotes,
        items: {
          create: quotation.items.map((item) => ({
            treatmentId: planItems.find((p) => p.id === item.planItemId)?.treatmentId ?? null,
            description: item.toothNumbers
              ? `${item.description} (${item.toothNumbers})`.slice(0, 190)
              : item.description,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            amount: item.quantity * Number(item.unitPrice),
            taxable: item.taxable,
          })),
        },
      },
      select: { id: true },
    })
    return { id: invoice.id, created: true }
  })
}
