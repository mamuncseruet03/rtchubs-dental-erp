import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'
import { buildSlots, isDate, toTime } from '@/lib/schedule'
import { closedReason, loadDoctorDay } from '@/lib/schedule-data'

// GET - Get available time slots for a doctor on a specific date
export async function GET(request: NextRequest) {
  const { error, hospitalId } = await requireAuthAndRole()

  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  try {
    const { searchParams } = new URL(request.url)
    const doctorId = searchParams.get('doctorId')
    const date = searchParams.get('date')?.slice(0, 10)
    const duration = parseInt(searchParams.get('duration') || '30') || 30

    if (!doctorId || !isDate(date)) {
      return NextResponse.json(
        { error: await translateError('Doctor ID and date are required') },
        { status: 400 }
      )
    }

    // Verify doctor belongs to this hospital
    const doctor = await prisma.staff.findFirst({
      where: { id: doctorId, hospitalId },
    })

    if (!doctor) {
      return NextResponse.json({ error: await translateError('Doctor not found') }, { status: 404 })
    }

    const { day, bookings, now } = await loadDoctorDay(hospitalId, doctorId, date)
    if (day.state !== 'open') {
      return NextResponse.json({ available: false, reason: await closedReason(day), slots: [] })
    }

    const slots = buildSlots({ day, bookings, duration, date, now })

    return NextResponse.json({
      available: true,
      date,
      doctorId,
      slots,
      workingHours: {
        start: toTime(day.open[0].start),
        end: toTime(day.open[day.open.length - 1].end),
      },
    })
  } catch (error) {
    logger.error({ err: error }, 'Error fetching time slots:')
    return NextResponse.json(
      { error: await translateError('Failed to fetch time slots') },
      { status: 500 }
    )
  }
}
