import { randomBytes } from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { Prisma } from '@/lib/generated/prisma/client'
import { prisma } from '@/lib/prisma'
import { isExpired, phoneKey, quotationSchema, SIGNER_RELATIONS } from '@/lib/quotation'
import { forBilling } from '@/lib/quotation-api'
import {
  clinicToday,
  lockQuotation,
  quotationData,
  QuotationError,
  quotationInclude,
} from '@/lib/services/quotation.service'

type Context = { params: Promise<{ id: string }> }

const actionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('share') }),
  z.object({
    action: z.literal('accept'),
    signedBy: z.string().trim().min(2).max(120),
    signedRelation: z.enum(SIGNER_RELATIONS),
  }),
  z.object({ action: z.literal('reject'), reason: z.string().trim().max(1_000).optional() }),
  z.object({ action: z.literal('cancel') }),
  z.object({ action: z.literal('version') }),
])

export const GET = (_request: NextRequest, { params }: Context) =>
  forBilling('Failed to load the quotation', async ({ hospitalId }) => {
    const { id } = await params
    const quotation = await prisma.quotation.findFirst({
      where: { id, hospitalId },
      include: quotationInclude,
    })
    if (!quotation) throw new QuotationError('Quotation not found', 404)
    const [versions, today] = await Promise.all([
      prisma.quotation.findMany({
        where: { hospitalId, quotationNo: quotation.quotationNo },
        select: { id: true, version: true, status: true },
        orderBy: { version: 'desc' },
      }),
      clinicToday(hospitalId),
    ])
    const { publicToken, ...rest } = quotation
    return NextResponse.json({
      ...rest,
      shared: !!publicToken,
      expired: isExpired(quotation, today),
      versions,
    })
  })

/** PUT: changes a draft. */
export const PUT = (request: NextRequest, { params }: Context) =>
  forBilling('Failed to save the quotation', async ({ hospitalId }) => {
    const { id } = await params
    const parsed = quotationSchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) throw new QuotationError('Check the quotation: something is missing')
    const { data, items } = await quotationData(hospitalId, parsed.data)
    await prisma.$transaction(async (tx) => {
      const quotation = await lockQuotation(tx, id, hospitalId)
      if (quotation.status !== 'DRAFT') {
        throw new QuotationError('Only a draft can be changed. Make a new version instead.')
      }
      await tx.quotation.update({
        where: { id },
        // Later versions are for the same patient.
        data: { ...data, patientId: quotation.patientId, items: { deleteMany: {}, create: items } },
      })
    })
    return NextResponse.json({ id })
  })

/** DELETE: a draft that nobody has seen. */
export const DELETE = (_request: NextRequest, { params }: Context) =>
  forBilling('Failed to delete the quotation', async ({ hospitalId }) => {
    const { id } = await params
    await prisma.$transaction(async (tx) => {
      const quotation = await lockQuotation(tx, id, hospitalId)
      if (quotation.status !== 'DRAFT') throw new QuotationError('Only a draft can be deleted')
      await tx.quotation.delete({ where: { id } })
    })
    return NextResponse.json({ success: true })
  })

/** PATCH: shares, answers, cancels, or makes the next version. */
export const PATCH = (request: NextRequest, { params }: Context) =>
  forBilling('Failed to update the quotation', async ({ hospitalId, userId }) => {
    const { id } = await params
    const parsed = actionSchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) throw new QuotationError('Check the quotation: something is missing')
    const input = parsed.data
    const today = await clinicToday(hospitalId)

    const result = await prisma.$transaction(async (tx) => {
      const quotation = await lockQuotation(tx, id, hospitalId)
      const open = ['DRAFT', 'SENT'].includes(quotation.status)

      if (input.action === 'share') {
        if (quotation.status === 'CANCELLED') {
          throw new QuotationError('This quotation was cancelled')
        }
        const patient = await tx.patient.findUnique({
          where: { id: quotation.patientId },
          select: { phone: true },
        })
        // The page asks for it, so without one nobody could open the link.
        if (phoneKey(patient?.phone).length < 4) {
          throw new QuotationError('Add a phone number for the patient first')
        }
        const publicToken = quotation.publicToken ?? randomBytes(24).toString('hex')
        await tx.quotation.update({
          where: { id },
          data: {
            publicToken,
            ...(quotation.status === 'DRAFT' && { status: 'SENT', sentAt: new Date() }),
          },
        })
        return { url: `${process.env.NEXTAUTH_URL ?? ''}/quote/${publicToken}` }
      }

      if (input.action === 'version') {
        if (quotation.invoices.length > 0) {
          throw new QuotationError('This quotation already has an invoice')
        }
        const last = await tx.quotation.findFirst({
          where: { hospitalId, quotationNo: quotation.quotationNo },
          orderBy: { version: 'desc' },
          select: { version: true },
        })
        if (last && last.version !== quotation.version) {
          throw new QuotationError('There is a newer version of this quotation')
        }
        const { validFrom, validUntil } = quotation
        const start = new Date(`${today}T00:00:00Z`)
        const next = await tx.quotation.create({
          data: {
            hospitalId,
            quotationNo: quotation.quotationNo,
            version: quotation.version + 1,
            patientId: quotation.patientId,
            treatmentPlanId: quotation.treatmentPlanId,
            createdById: userId,
            validFrom: start,
            // Valid for as many days as before, from today.
            validUntil:
              validUntil && new Date(start.getTime() + validUntil.getTime() - validFrom.getTime()),
            subtotal: quotation.subtotal,
            discountType: quotation.discountType,
            discountValue: quotation.discountValue,
            discountAmount: quotation.discountAmount,
            taxComponents: (quotation.taxComponents ?? Prisma.DbNull) as Prisma.InputJsonValue,
            taxAmount: quotation.taxAmount,
            totalAmount: quotation.totalAmount,
            patientNotes: quotation.patientNotes,
            internalNotes: quotation.internalNotes,
            items: {
              create: quotation.items.map(({ id: _id, quotationId: _quotation, ...item }) => item),
            },
          },
          select: { id: true },
        })
        if (quotation.status !== 'REJECTED') {
          await tx.quotation.update({ where: { id }, data: { status: 'CANCELLED' } })
        }
        return next
      }

      if (input.action === 'cancel') {
        if (quotation.invoices.length > 0) {
          throw new QuotationError('This quotation already has an invoice')
        }
        await tx.quotation.update({ where: { id }, data: { status: 'CANCELLED' } })
        return { id }
      }

      if (!open) throw new QuotationError('This quotation was already answered')
      if (input.action === 'accept' && isExpired(quotation, today)) {
        throw new QuotationError('This quotation has expired. Make a new version.')
      }
      await tx.quotation.update({
        where: { id },
        data: {
          answeredAt: new Date(),
          answeredVia: 'STAFF',
          ...(input.action === 'accept'
            ? {
                status: 'ACCEPTED',
                signedBy: input.signedBy,
                signedRelation: input.signedRelation,
              }
            : { status: 'REJECTED', rejectionReason: input.reason || null }),
        },
      })
      return { id }
    })
    return NextResponse.json(result)
  })
