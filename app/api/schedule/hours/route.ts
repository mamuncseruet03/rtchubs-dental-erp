import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'
import { addDays, clinicWeekday, dayOfWeek, summarizeWeek, toTime } from '@/lib/schedule'
import { canEditSchedule, loadSchedule } from '@/lib/schedule-data'
import { weeklyHoursSchema } from '@/lib/schedule-schema'

/**
 * GET /api/schedule/hours[?staffId]: the weekly hours of the clinic, or of a
 * staff member. `inherited` says a staff member has none of their own and
 * follows the clinic's, which are returned.
 */
export async function GET(request: NextRequest) {
  const { error, hospitalId } = await requireAuthAndRole()
  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  try {
    const staffId = request.nextUrl.searchParams.get('staffId')
    if (staffId) {
      const staff = await prisma.staff.findFirst({ where: { id: staffId, hospitalId } })
      if (!staff) {
        return NextResponse.json(
          { error: await translateError('Staff not found') },
          { status: 404 }
        )
      }
      const own = await prisma.staffShift.findMany({
        where: { hospitalId, staffId, isActive: true },
        select: { dayOfWeek: true, startTime: true, endTime: true },
        orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
      })
      if (own.length > 0) return NextResponse.json({ shifts: own, inherited: false })
    }

    // Any seven dates in a row give each weekday once.
    const sunday = '2026-01-04'
    const { rules } = await loadSchedule(hospitalId, sunday, sunday, [])
    const shifts = [0, 1, 2, 3, 4, 5, 6].flatMap((offset) => {
      const date = addDays(sunday, offset)
      return clinicWeekday(rules, date).map((i) => ({
        dayOfWeek: dayOfWeek(date),
        startTime: toTime(i.start),
        endTime: toTime(i.end),
      }))
    })
    return NextResponse.json({ shifts, inherited: !!staffId })
  } catch (error) {
    logger.error({ err: error }, 'Error loading weekly hours:')
    return NextResponse.json(
      { error: await translateError('Failed to load the hours') },
      { status: 500 }
    )
  }
}

/**
 * PUT /api/schedule/hours: replaces the weekly hours. An admin sets anyone's
 * and the clinic's; a doctor only their own. A staff member saved without any
 * shift goes back to following the clinic.
 */
export async function PUT(request: NextRequest) {
  const { error, hospitalId, user } = await requireAuthAndRole(['ADMIN', 'DOCTOR'])
  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  try {
    const parsed = weeklyHoursSchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: await translateError(
            'Check the hours: each shift must end after it starts and shifts must not overlap'
          ),
        },
        { status: 400 }
      )
    }
    const { shifts } = parsed.data
    const staffId = parsed.data.staffId ?? null
    if (!canEditSchedule(user, staffId)) {
      return NextResponse.json({ error: await translateError('Forbidden') }, { status: 403 })
    }

    const rows = shifts.map(({ dayOfWeek, startTime, endTime }) => ({
      hospitalId,
      dayOfWeek,
      startTime,
      endTime,
    }))

    if (staffId) {
      const staff = await prisma.staff.findFirst({ where: { id: staffId, hospitalId } })
      if (!staff) {
        return NextResponse.json(
          { error: await translateError('Staff not found') },
          { status: 404 }
        )
      }
      await prisma.$transaction(async (tx) => {
        await tx.staffShift.deleteMany({ where: { staffId, hospitalId } })
        if (rows.length > 0) {
          await tx.staffShift.createMany({ data: rows.map((r) => ({ ...r, staffId })) })
        }
      })
    } else {
      // No shifts would mean "not set" and bring the old hours back.
      if (rows.length === 0) {
        return NextResponse.json(
          { error: await translateError('The clinic needs hours on at least one day') },
          { status: 400 }
        )
      }
      await prisma.$transaction(async (tx) => {
        await tx.clinicShift.deleteMany({ where: { hospitalId } })
        await tx.clinicShift.createMany({ data: rows })
        await tx.hospital.update({
          where: { id: hospitalId },
          data: { workingHours: summarizeWeek(shifts) },
        })
      })
    }
    return NextResponse.json({ shifts, inherited: !!staffId && shifts.length === 0 })
  } catch (error) {
    logger.error({ err: error }, 'Error saving weekly hours:')
    return NextResponse.json(
      { error: await translateError('Failed to save the hours') },
      { status: 500 }
    )
  }
}
