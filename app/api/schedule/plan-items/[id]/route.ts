import { NextRequest, NextResponse } from 'next/server'

import { prisma } from '@/lib/prisma'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'

/**
 * POST /api/schedule/plan-items/[id]: finishing a visit marks its procedures
 * done. This opens one again that wasn't, so that it can be booked anew.
 */
export async function POST(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, hospitalId } = await requireAuthAndRole(['ADMIN', 'DOCTOR', 'RECEPTIONIST'])
  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  try {
    const { id } = await params
    // One recorded as a treatment stays done: that record would still say so.
    const { count } = await prisma.treatmentPlanItem.updateMany({
      where: { id, treatmentPlan: { hospitalId }, status: 'COMPLETED', treatmentId: null },
      data: { status: 'PENDING', appointmentId: null },
    })
    if (count === 0) {
      return NextResponse.json(
        { error: await translateError('Planned procedure not found') },
        { status: 404 }
      )
    }
    await prisma.treatmentPlan.updateMany({
      where: { hospitalId, status: 'COMPLETED', items: { some: { id } } },
      data: { status: 'IN_PROGRESS', completedDate: null },
    })
    return NextResponse.json({ success: true })
  } catch (error) {
    logger.error({ err: error }, 'Error reopening planned procedure:')
    return NextResponse.json(
      { error: await translateError('Failed to update the planned procedure') },
      { status: 500 }
    )
  }
}
