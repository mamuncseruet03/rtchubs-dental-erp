import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'
import { buildSlots, isDate } from '@/lib/schedule'
import { closedReason, loadDoctorDay } from '@/lib/schedule-data'

/**
 * GET: Public slot availability by hospital slug.
 * Query params: doctorId, date, duration (optional, default 30)
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params
    const { searchParams } = new URL(req.url)
    const doctorId = searchParams.get('doctorId')
    const date = searchParams.get('date')?.slice(0, 10)
    const duration = parseInt(searchParams.get('duration') || '30') || 30

    if (!doctorId || !isDate(date)) {
      return NextResponse.json(
        { error: await translateError('doctorId and date are required') },
        { status: 400 }
      )
    }

    const hospital = await prisma.hospital.findUnique({
      where: { slug },
      select: { id: true, workingHours: true, patientPortalEnabled: true },
    })

    if (!hospital) {
      return NextResponse.json({ error: await translateError('Clinic not found') }, { status: 404 })
    }

    if (!hospital.patientPortalEnabled) {
      return NextResponse.json(
        { error: await translateError('Online booking is not enabled') },
        { status: 403 }
      )
    }

    const hospitalId = hospital.id

    // Verify doctor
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

    return NextResponse.json({ available: true, date, doctorId, slots })
  } catch (err: unknown) {
    logger.error({ err }, 'Public slots error:')
    return NextResponse.json(
      { error: await translateError('Failed to fetch slots') },
      { status: 500 }
    )
  }
}
