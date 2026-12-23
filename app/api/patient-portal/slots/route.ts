import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requirePatientAuth } from '@/lib/patient-auth'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'
import { buildSlots, isDate } from '@/lib/schedule'
import { closedReason, loadDoctorDay } from '@/lib/schedule-data'

/**
 * GET: Available slots for the patient's hospital.
 * Query: doctorId, date
 */
export async function GET(req: NextRequest) {
  const { error, patient } = await requirePatientAuth(req)
  if (error) return error

  try {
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

    const hospitalId = patient!.hospitalId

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
    logger.error({ err }, 'Portal slots error:')
    return NextResponse.json(
      { error: await translateError('Failed to fetch slots') },
      { status: 500 }
    )
  }
}
