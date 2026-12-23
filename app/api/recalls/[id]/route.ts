import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'
import { isDate, toUTCDate } from '@/lib/schedule'

const changeSchema = z.object({
  status: z.enum(['OPEN', 'DONE', 'DISMISSED']).optional(),
  dueDate: z.string().refine(isDate).optional(),
})

/** PUT /api/recalls/[id]: moves it to another date, closes it or opens it again. */
export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, hospitalId } = await requireAuthAndRole(['ADMIN', 'DOCTOR', 'RECEPTIONIST'])
  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  try {
    const parsed = changeSchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) {
      return NextResponse.json(
        { error: await translateError('Check the dates and hours') },
        { status: 400 }
      )
    }
    const { status, dueDate } = parsed.data
    const { count } = await prisma.recall.updateMany({
      where: { id: (await params).id, hospitalId },
      data: {
        ...(status ? { status } : {}),
        // A new date earns a new reminder.
        ...(dueDate
          ? { dueDate: toUTCDate(dueDate), lastRemindedAt: null, remindError: null }
          : {}),
      },
    })
    if (count === 0) {
      return NextResponse.json({ error: await translateError('Recall not found') }, { status: 404 })
    }
    return NextResponse.json({ success: true })
  } catch (error) {
    logger.error({ err: error }, 'Error updating recall:')
    return NextResponse.json(
      { error: await translateError('Failed to save the recall') },
      { status: 500 }
    )
  }
}
