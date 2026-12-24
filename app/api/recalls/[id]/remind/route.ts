import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'
import { sendRecall } from '@/lib/recalls'

const reminderSchema = z.object({
  channel: z.enum(['EMAIL', 'SMS', 'WHATSAPP']),
  subject: z.string().trim().max(150).default(''),
  message: z.string().trim().min(1).max(1000),
})

/**
 * POST /api/recalls/[id]/remind: sends the patient a reminder. WhatsApp is sent
 * by the person at the desk in their own app; this only notes that they did.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, hospitalId } = await requireAuthAndRole(['ADMIN', 'DOCTOR', 'RECEPTIONIST'])
  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  try {
    const parsed = reminderSchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) {
      return NextResponse.json(
        { error: await translateError('Write a message first') },
        { status: 400 }
      )
    }
    const { channel, message } = parsed.data
    const recall = await prisma.recall.findFirst({
      where: { id: (await params).id, hospitalId },
      include: { patient: true, hospital: { select: { name: true } } },
    })
    if (!recall) {
      return NextResponse.json({ error: await translateError('Recall not found') }, { status: 404 })
    }
    if (channel !== 'WHATSAPP') {
      const subject = parsed.data.subject || recall.hospital.name
      try {
        await sendRecall(channel, { hospitalId, patient: recall.patient, subject, message })
      } catch (err) {
        logger.warn({ err, recallId: recall.id }, 'Recall reminder not sent')
        const reason = err instanceof Error ? err.message : ''
        await prisma.recall.update({
          where: { id: recall.id },
          data: { remindError: reason.slice(0, 190) },
        })
        return NextResponse.json(
          { error: await translateError('The reminder could not be sent: {reason}', { reason }) },
          { status: 502 }
        )
      }
    }
    await prisma.recall.update({
      where: { id: recall.id },
      data: { lastRemindedAt: new Date(), remindError: null },
    })
    return NextResponse.json({ success: true })
  } catch (error) {
    logger.error({ err: error }, 'Error sending recall reminder:')
    return NextResponse.json(
      { error: await translateError('Failed to save the recall') },
      { status: 500 }
    )
  }
}
