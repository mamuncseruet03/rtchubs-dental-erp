import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { translateError } from '@/lib/i18n/api-messages'
import { logger } from '@/lib/logger'
import { prisma } from '@/lib/prisma'
import { CLINIC_LETTERHEAD, isExpired, phoneKey, SIGNER_RELATIONS } from '@/lib/quotation'
import { checkRateLimit } from '@/lib/rate-limit'
import { clinicToday } from '@/lib/services/quotation.service'

const schema = z.object({
  phone: z.string().regex(/^\d{4}$/),
  answer: z
    .discriminatedUnion('action', [
      z.object({
        action: z.literal('accept'),
        signedBy: z.string().trim().min(2).max(120),
        signedRelation: z.enum(SIGNER_RELATIONS),
      }),
      z.object({ action: z.literal('reject'), reason: z.string().trim().max(1_000).optional() }),
    ])
    .optional(),
})

const refuse = async (message: string, status: number) =>
  NextResponse.json({ error: await translateError(message) }, { status })

/**
 * POST /api/public/quotation/[token]: the quotation behind a shared link, for
 * whoever also knows the last four digits of the patient's phone number, and
 * the patient's answer to it.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await params
    const parsed = schema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) return refuse('Enter the last four digits of your phone number', 400)

    const found = await prisma.quotation.findUnique({
      where: { publicToken: token },
      include: {
        items: { orderBy: { sortOrder: 'asc' } },
        hospital: { select: CLINIC_LETTERHEAD },
        patient: { select: { firstName: true, lastName: true, phone: true } },
      },
    })
    if (!found || found.status === 'CANCELLED') {
      return refuse('This quotation is no longer available', 404)
    }
    // Every try counts, right or wrong: there are only 10,000 to guess from.
    const { allowed } = await checkRateLimit(`quotation:${found.id}`, 10, 15 * 60_000)
    if (!allowed) return refuse('Too many tries. Please wait 15 minutes.', 429)
    if (phoneKey(found.patient.phone) !== parsed.data.phone) {
      return refuse('These digits do not match the phone number we have', 403)
    }

    const expired = isExpired(found, await clinicToday(found.hospitalId))
    let current = found
    const { answer } = parsed.data
    if (answer) {
      if (expired) return refuse('This quotation has expired. Please contact the clinic.', 409)
      // Only while it is still open: the clinic may have answered meanwhile.
      const { count } = await prisma.quotation.updateMany({
        where: { id: found.id, status: 'SENT' },
        data: {
          answeredAt: new Date(),
          answeredVia: 'LINK',
          ...(answer.action === 'accept'
            ? {
                status: 'ACCEPTED',
                signedBy: answer.signedBy,
                signedRelation: answer.signedRelation,
              }
            : { status: 'REJECTED', rejectionReason: answer.reason || null }),
        },
      })
      if (count === 0) return refuse('This quotation was already answered', 409)
      current = { ...found, status: answer.action === 'accept' ? 'ACCEPTED' : 'REJECTED' }
    }

    // Named one by one: the clinic's own notes must not reach the page.
    return NextResponse.json({
      quotationNo: current.quotationNo,
      version: current.version,
      status: current.status,
      expired,
      validFrom: current.validFrom,
      validUntil: current.validUntil,
      createdAt: current.createdAt,
      subtotal: current.subtotal,
      discountAmount: current.discountAmount,
      taxComponents: current.taxComponents,
      totalAmount: current.totalAmount,
      patientNotes: current.patientNotes,
      patient: { firstName: current.patient.firstName, lastName: current.patient.lastName },
      hospital: current.hospital,
      items: current.items.map((item) => ({
        id: item.id,
        description: item.description,
        toothNumbers: item.toothNumbers,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        discountAmount: item.discountAmount,
        amount: item.amount,
      })),
    })
  } catch (error) {
    logger.error({ err: error }, 'Error on a shared quotation:')
    return refuse('Something went wrong. Please try again.', 500)
  }
}
