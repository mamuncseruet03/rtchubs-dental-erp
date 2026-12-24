import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'
import { canEditSchedule } from '@/lib/schedule-data'

/** DELETE /api/schedule/exceptions/[id]: the usual hours apply again. */
export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, hospitalId, user } = await requireAuthAndRole(['ADMIN', 'DOCTOR'])
  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  try {
    const { id } = await params
    const exception = await prisma.scheduleException.findFirst({ where: { id, hospitalId } })
    if (!exception) {
      return NextResponse.json(
        { error: await translateError('Special date not found') },
        { status: 404 }
      )
    }
    if (!canEditSchedule(user, exception.staffId)) {
      return NextResponse.json({ error: await translateError('Forbidden') }, { status: 403 })
    }
    await prisma.scheduleException.delete({ where: { id } })
    return NextResponse.json({ success: true })
  } catch (error) {
    logger.error({ err: error }, 'Error deleting schedule exception:')
    return NextResponse.json(
      { error: await translateError('Failed to delete the special date') },
      { status: 500 }
    )
  }
}
