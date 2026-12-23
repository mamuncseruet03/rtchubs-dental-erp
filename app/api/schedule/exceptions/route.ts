import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'
import { FREED_STATUSES, isDate, toDateKey, toUTCDate } from '@/lib/schedule'
import { canEditSchedule, jsonOrNull } from '@/lib/schedule-data'
import { exceptionSchema } from '@/lib/schedule-schema'

/**
 * GET /api/schedule/exceptions[?staffId][&from]: dates with other hours than
 * usual, for the clinic or for a staff member. Why someone is away is only
 * shown to an admin and to themselves.
 */
export async function GET(request: NextRequest) {
  const { error, hospitalId, user } = await requireAuthAndRole()
  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  try {
    const staffId = request.nextUrl.searchParams.get('staffId')
    const from = request.nextUrl.searchParams.get('from')
    const exceptions = await prisma.scheduleException.findMany({
      where: {
        hospitalId,
        staffId,
        ...(isDate(from) ? { endDate: { gte: toUTCDate(from) } } : {}),
      },
      orderBy: [{ startDate: 'asc' }, { createdAt: 'asc' }],
      take: 200,
    })
    const showReason = !staffId || canEditSchedule(user, staffId)
    return NextResponse.json({
      exceptions: exceptions.map((e) => ({
        id: e.id,
        staffId: e.staffId,
        startDate: toDateKey(e.startDate),
        endDate: toDateKey(e.endDate),
        kind: e.kind,
        hours: e.hours ?? [],
        reason: showReason ? e.reason : null,
      })),
    })
  } catch (error) {
    logger.error({ err: error }, 'Error loading schedule exceptions:')
    return NextResponse.json(
      { error: await translateError('Failed to load the special dates') },
      { status: 500 }
    )
  }
}

/**
 * POST /api/schedule/exceptions: adds one. The answer counts the appointments
 * already booked on dates that are now closed, so someone can move them.
 */
export async function POST(request: NextRequest) {
  const { error, hospitalId, user } = await requireAuthAndRole(['ADMIN', 'DOCTOR'])
  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  try {
    const parsed = exceptionSchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) {
      return NextResponse.json(
        { error: await translateError('Check the dates and hours') },
        { status: 400 }
      )
    }
    const data = parsed.data
    const staffId = data.staffId ?? null
    if (!canEditSchedule(user, staffId)) {
      return NextResponse.json({ error: await translateError('Forbidden') }, { status: 403 })
    }
    if (staffId) {
      const staff = await prisma.staff.findFirst({ where: { id: staffId, hospitalId } })
      if (!staff) {
        return NextResponse.json(
          { error: await translateError('Staff not found') },
          { status: 404 }
        )
      }
    }

    const range = { gte: toUTCDate(data.startDate), lte: toUTCDate(data.endDate) }
    const exception = await prisma.scheduleException.create({
      data: {
        hospitalId,
        staffId,
        startDate: range.gte,
        endDate: range.lte,
        kind: data.kind,
        hours: jsonOrNull(data.kind === 'CUSTOM_HOURS' ? data.hours : []),
        reason: data.reason || null,
      },
    })
    const affected =
      data.kind === 'CLOSED'
        ? await prisma.appointment.count({
            where: {
              hospitalId,
              scheduledDate: range,
              ...(staffId ? { doctorId: staffId } : {}),
              status: { notIn: [...FREED_STATUSES, 'COMPLETED'] },
            },
          })
        : 0
    return NextResponse.json({ id: exception.id, affected }, { status: 201 })
  } catch (error) {
    logger.error({ err: error }, 'Error creating schedule exception:')
    return NextResponse.json(
      { error: await translateError('Failed to save the special dates') },
      { status: 500 }
    )
  }
}
