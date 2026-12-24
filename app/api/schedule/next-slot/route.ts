import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'
import { isDate } from '@/lib/schedule'
import { findNextSlot } from '@/lib/schedule-data'

/**
 * GET /api/schedule/next-slot?duration[&doctorId][&from]: the first free time,
 * with that doctor or with any. `slot` is null when the next 60 days are full.
 */
export async function GET(request: NextRequest) {
  const { error, hospitalId } = await requireAuthAndRole()
  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  try {
    const params = request.nextUrl.searchParams
    const duration = Number(params.get('duration') ?? 30)
    const doctorId = params.get('doctorId')
    const from = params.get('from')
    if (!Number.isInteger(duration) || duration < 5 || duration > 480) {
      return NextResponse.json(
        { error: await translateError('Duration must be between 5 and 480 minutes') },
        { status: 400 }
      )
    }
    const doctors = await prisma.staff.findMany({
      where: {
        hospitalId,
        isActive: true,
        ...(doctorId ? { id: doctorId } : { user: { role: 'DOCTOR', isActive: true } }),
      },
      select: { id: true },
    })
    if (doctorId && doctors.length === 0) {
      return NextResponse.json({ error: await translateError('Doctor not found') }, { status: 404 })
    }
    const slot = await findNextSlot({
      hospitalId,
      doctorIds: doctors.map((d) => d.id),
      duration,
      from: isDate(from) ? from : undefined,
    })
    return NextResponse.json({ slot })
  } catch (error) {
    logger.error({ err: error }, 'Error finding the next free slot:')
    return NextResponse.json(
      { error: await translateError('Failed to fetch time slots') },
      { status: 500 }
    )
  }
}
