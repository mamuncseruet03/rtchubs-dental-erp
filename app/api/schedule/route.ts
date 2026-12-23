import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'
import { addDays, clinicNow, datesBetween, isDate, resolveDay, toUTCDate } from '@/lib/schedule'
import { getChairs, loadSchedule } from '@/lib/schedule-data'

const MAX_DAYS = 42

/**
 * GET /api/schedule?from&to: all the schedule screen shows for some dates:
 * appointments, doctors, chairs, and the open hours of the clinic and of each
 * doctor. Dates and times are on the clinic's clock.
 */
export async function GET(request: NextRequest) {
  const { error, hospitalId } = await requireAuthAndRole()
  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  try {
    const from = request.nextUrl.searchParams.get('from')
    const to = request.nextUrl.searchParams.get('to') ?? from
    if (!isDate(from) || !isDate(to) || to < from || to > addDays(from, MAX_DAYS)) {
      return NextResponse.json(
        { error: await translateError('A valid date range is required') },
        { status: 400 }
      )
    }

    const [{ rules, timezone }, activeDoctors, chairs, appointments] = await Promise.all([
      loadSchedule(hospitalId, from, to),
      prisma.staff.findMany({
        where: { hospitalId, isActive: true, user: { role: 'DOCTOR', isActive: true } },
        select: { id: true, firstName: true, lastName: true, specialization: true },
        orderBy: [{ firstName: 'asc' }, { id: 'asc' }],
      }),
      getChairs(hospitalId),
      prisma.appointment.findMany({
        where: { hospitalId, scheduledDate: { gte: toUTCDate(from), lte: toUTCDate(to) } },
        select: {
          id: true,
          appointmentNo: true,
          patientId: true,
          doctorId: true,
          scheduledDate: true,
          scheduledTime: true,
          duration: true,
          chairNumber: true,
          appointmentType: true,
          status: true,
          priority: true,
          chiefComplaint: true,
          notes: true,
          checkedInAt: true,
          startedAt: true,
          isVirtual: true,
          patient: {
            select: { id: true, patientId: true, firstName: true, lastName: true, phone: true },
          },
          planItems: {
            select: {
              id: true,
              toothNumbers: true,
              status: true,
              procedure: { select: { name: true } },
            },
          },
          doctor: { select: { id: true, firstName: true, lastName: true, specialization: true } },
        },
        orderBy: [{ scheduledDate: 'asc' }, { scheduledTime: 'asc' }],
      }),
    ])

    // Someone who has left, or treats without the doctor role, still shows
    // while appointments in these dates are theirs.
    const doctors = [...activeDoctors]
    for (const { doctor } of appointments) {
      if (!doctors.some((d) => d.id === doctor.id)) doctors.push(doctor)
    }

    const dates = datesBetween(from, to)
    const days = (staffId?: string) =>
      Object.fromEntries(dates.map((date) => [date, resolveDay(rules, date, staffId)]))

    return NextResponse.json({
      from,
      to,
      now: clinicNow(timezone),
      doctors,
      chairs,
      clinicDays: days(),
      doctorDays: Object.fromEntries(doctors.map((d) => [d.id, days(d.id)])),
      appointments: appointments.map(({ doctor: _doctor, ...a }) => ({
        ...a,
        scheduledDate: a.scheduledDate.toISOString().slice(0, 10),
      })),
    })
  } catch (error) {
    logger.error({ err: error }, 'Error loading schedule:')
    return NextResponse.json(
      { error: await translateError('Failed to load the schedule') },
      { status: 500 }
    )
  }
}
