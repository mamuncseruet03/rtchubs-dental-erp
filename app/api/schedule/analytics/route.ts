import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'
import { addDays, datesBetween, isDate, resolveDay, totalMinutes, toUTCDate } from '@/lib/schedule'
import { getChairs, loadSchedule } from '@/lib/schedule-data'

const MAX_DAYS = 366

/**
 * GET /api/schedule/analytics?from&to: how full the schedule is: booked
 * against open minutes for each doctor and chair, and bookings by hour.
 */
export async function GET(request: NextRequest) {
  const { error, hospitalId } = await requireAuthAndRole(['ADMIN', 'RECEPTIONIST'])
  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  try {
    const from = request.nextUrl.searchParams.get('from')
    const to = request.nextUrl.searchParams.get('to')
    if (!isDate(from) || !isDate(to) || to < from || to > addDays(from, MAX_DAYS)) {
      return NextResponse.json(
        { error: await translateError('A valid date range is required') },
        { status: 400 }
      )
    }

    const [{ rules }, chairs, doctors, all] = await Promise.all([
      loadSchedule(hospitalId, from, to),
      getChairs(hospitalId),
      prisma.staff.findMany({
        where: { hospitalId, isActive: true, user: { role: 'DOCTOR', isActive: true } },
        select: { id: true, firstName: true, lastName: true },
        orderBy: { firstName: 'asc' },
      }),
      prisma.appointment.findMany({
        where: { hospitalId, scheduledDate: { gte: toUTCDate(from), lte: toUTCDate(to) } },
        select: {
          doctorId: true,
          chairNumber: true,
          scheduledTime: true,
          duration: true,
          status: true,
        },
      }),
    ])

    // A no-show still held its slot; a cancelled or moved visit gave it back.
    const booked = all.filter((a) => a.status !== 'CANCELLED' && a.status !== 'RESCHEDULED')
    const minutes = (rows: { duration: number }[]) => rows.reduce((sum, a) => sum + a.duration, 0)
    const dates = datesBetween(from, to)
    const openMinutes = (staffId?: string) =>
      dates.reduce((sum, date) => sum + totalMinutes(resolveDay(rules, date, staffId).open), 0)
    const row = (id: string, name: string, bookedMinutes: number, open: number) => ({
      id,
      name,
      bookedMinutes,
      openMinutes: open,
      rate: open > 0 ? Math.round((bookedMinutes / open) * 100) : null,
    })
    const clinicMinutes = openMinutes()
    const byHour = new Map<number, number>()
    for (const a of booked) {
      const hour = Number(a.scheduledTime.slice(0, 2))
      byHour.set(hour, (byHour.get(hour) ?? 0) + 1)
    }

    return NextResponse.json({
      totals: {
        appointments: all.length,
        cancelled: all.filter((a) => a.status === 'CANCELLED').length,
        noShow: all.filter((a) => a.status === 'NO_SHOW').length,
        completed: all.filter((a) => a.status === 'COMPLETED').length,
      },
      doctors: doctors.map((d) =>
        row(
          d.id,
          `${d.firstName} ${d.lastName}`,
          minutes(booked.filter((a) => a.doctorId === d.id)),
          openMinutes(d.id)
        )
      ),
      chairs: chairs
        .filter((c) => c.isActive)
        .map((c) =>
          row(
            c.id,
            c.name,
            minutes(booked.filter((a) => a.chairNumber === c.number)),
            clinicMinutes
          )
        ),
      withoutChair: booked.filter((a) => !a.chairNumber).length,
      hours: [...byHour].sort(([a], [b]) => a - b).map(([hour, count]) => ({ hour, count })),
    })
  } catch (error) {
    logger.error({ err: error }, 'Error loading schedule analytics:')
    return NextResponse.json(
      { error: await translateError('Failed to load the schedule report') },
      { status: 500 }
    )
  }
}
