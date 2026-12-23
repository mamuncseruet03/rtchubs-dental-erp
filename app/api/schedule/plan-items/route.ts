import { NextRequest, NextResponse } from 'next/server'

import { prisma } from '@/lib/prisma'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'
import { openPlanItems } from '@/lib/visit-links'

/**
 * GET /api/schedule/plan-items?patientId[&appointmentId]: the procedures of a
 * patient's treatment plans that can be booked, or are booked in that visit.
 */
export async function GET(request: NextRequest) {
  const { error, hospitalId } = await requireAuthAndRole()
  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  try {
    const patientId = request.nextUrl.searchParams.get('patientId')
    if (!patientId) {
      return NextResponse.json(
        { error: await translateError('Patient not found') },
        { status: 400 }
      )
    }
    const appointmentId = request.nextUrl.searchParams.get('appointmentId') ?? undefined
    const items = await prisma.treatmentPlanItem.findMany({
      where: openPlanItems(hospitalId, patientId, appointmentId),
      select: {
        id: true,
        toothNumbers: true,
        status: true,
        appointmentId: true,
        procedure: { select: { name: true, defaultDuration: true } },
        treatmentPlan: { select: { id: true, title: true } },
      },
      orderBy: [{ treatmentPlan: { createdAt: 'desc' } }, { priority: 'asc' }],
      take: 100,
    })
    return NextResponse.json({ items })
  } catch (error) {
    logger.error({ err: error }, 'Error loading planned procedures:')
    return NextResponse.json(
      { error: await translateError('Failed to load the planned procedures') },
      { status: 500 }
    )
  }
}
