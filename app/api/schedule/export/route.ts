import { NextRequest, NextResponse } from 'next/server'

import { prisma } from '@/lib/prisma'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'
import { addDays, FREED_STATUSES, isDate, toDateKey, toUTCDate } from '@/lib/schedule'
import { buildCalendar } from '@/lib/ics'

const MAX_DAYS = 366

/**
 * GET /api/schedule/export: a calendar file. Either `appointmentId`, or
 * `from` and `to` with an optional `doctorId` and `chair`. Leaves out what was
 * called off, and medical details, as the file ends up in other apps.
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
    const appointmentId = params.get('appointmentId')
    const from = params.get('from')
    const to = params.get('to')
    const chair = params.get('chair')
    let range = {}
    if (!appointmentId) {
      if (!isDate(from) || !isDate(to) || to < from || to > addDays(from, MAX_DAYS)) {
        return NextResponse.json(
          { error: await translateError('A valid date range is required') },
          { status: 400 }
        )
      }
      range = { scheduledDate: { gte: toUTCDate(from), lte: toUTCDate(to) } }
    }
    const doctorId = params.get('doctorId')
    const [hospital, chairs, appointments] = await Promise.all([
      prisma.hospital.findUnique({ where: { id: hospitalId } }),
      prisma.chair.findMany({ where: { hospitalId } }),
      prisma.appointment.findMany({
        where: {
          hospitalId,
          ...(appointmentId ? { id: appointmentId } : range),
          ...(doctorId ? { doctorId } : {}),
          ...(chair ? { chairNumber: Number(chair) || null } : {}),
          status: { notIn: [...FREED_STATUSES] },
        },
        include: {
          patient: { select: { firstName: true, lastName: true, phone: true } },
          doctor: { select: { firstName: true, lastName: true } },
        },
        orderBy: [{ scheduledDate: 'asc' }, { scheduledTime: 'asc' }],
      }),
    ])
    if (appointmentId && appointments.length === 0) {
      return NextResponse.json(
        { error: await translateError('Appointment not found') },
        { status: 404 }
      )
    }

    const place = [hospital?.name, hospital?.address, hospital?.city].filter(Boolean).join(', ')
    const file = buildCalendar(
      hospital?.name ?? '',
      appointments.map((a) => ({
        uid: a.id,
        date: toDateKey(a.scheduledDate),
        time: a.scheduledTime,
        duration: a.duration,
        summary: `${a.patient.firstName} ${a.patient.lastName}`,
        description: [
          a.appointmentNo,
          `Dr. ${a.doctor.firstName} ${a.doctor.lastName}`,
          chairs.find((c) => c.number === a.chairNumber)?.name,
          a.patient.phone,
        ]
          .filter(Boolean)
          .join('\n'),
        location: place,
        tentative: a.status === 'SCHEDULED',
        updatedAt: a.updatedAt,
      })),
      hospital?.timezone ?? null
    )
    const name = appointmentId ? appointments[0].appointmentNo : `schedule-${from}-${to}`
    return new NextResponse(file, {
      headers: {
        'Content-Type': 'text/calendar; charset=utf-8',
        'Content-Disposition': `attachment; filename="${name}.ics"`,
        'Cache-Control': 'no-store',
      },
    })
  } catch (error) {
    logger.error({ err: error }, 'Error exporting schedule:')
    return NextResponse.json(
      { error: await translateError('Failed to load the schedule') },
      { status: 500 }
    )
  }
}
