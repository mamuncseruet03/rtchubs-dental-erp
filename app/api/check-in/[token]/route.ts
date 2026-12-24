import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'
import { checkRateLimit, getClientIp } from '@/lib/rate-limit'
import { readCheckInToken } from '@/lib/check-in-token'
import { clinicNow, toDateKey, toMinutes } from '@/lib/schedule'

type Context = { params: Promise<{ token: string }> }

/**
 * The page behind a check-in QR code. No sign-in: the token, which staff
 * created minutes ago, stands for one appointment. It says only what the
 * patient at the desk needs, not who they are.
 */
async function open(request: NextRequest, { params }: Context) {
  const limit = await checkRateLimit(`check-in:${getClientIp(request)}`, 30, 60_000)
  if (!limit.allowed) {
    return {
      error: NextResponse.json(
        { error: await translateError('Too many attempts. Please try again later.') },
        { status: 429 }
      ),
    }
  }
  const claims = await readCheckInToken((await params).token)
  const appointment = claims
    ? await prisma.appointment.findFirst({
        where: { id: claims.appointmentId, hospitalId: claims.hospitalId },
        include: { hospital: { select: { name: true, timezone: true } } },
      })
    : null
  if (!appointment) {
    return {
      error: NextResponse.json(
        {
          error: await translateError(
            'This check-in code has expired. Please ask at the front desk.'
          ),
        },
        { status: 410 }
      ),
    }
  }
  return { appointment }
}

const view = (a: { status: string; scheduledTime: string; hospital: { name: string } }) => ({
  clinic: a.hospital.name,
  time: a.scheduledTime,
  status: a.status,
})

export async function GET(request: NextRequest, context: Context) {
  try {
    const { error, appointment } = await open(request, context)
    if (error) return error
    return NextResponse.json(view(appointment))
  } catch (error) {
    logger.error({ err: error }, 'Error opening check-in code:')
    return NextResponse.json({ error: await translateError('Failed to check in') }, { status: 500 })
  }
}

export async function POST(request: NextRequest, context: Context) {
  try {
    const { error, appointment } = await open(request, context)
    if (error) return error
    // Scanning again is fine: say where the visit stands.
    if (['CHECKED_IN', 'IN_PROGRESS', 'COMPLETED'].includes(appointment.status)) {
      return NextResponse.json(view(appointment))
    }
    const now = clinicNow(appointment.hospital.timezone)
    if (
      !['SCHEDULED', 'CONFIRMED'].includes(appointment.status) ||
      toDateKey(appointment.scheduledDate) !== now.date
    ) {
      return NextResponse.json(
        {
          error: await translateError(
            'This appointment cannot be checked in now. Please ask at the front desk.'
          ),
        },
        { status: 409 }
      )
    }
    const updated = await prisma.appointment.update({
      where: { id: appointment.id },
      data: {
        status: 'CHECKED_IN',
        checkedInAt: new Date(),
        waitTime: Math.max(0, now.minutes - toMinutes(appointment.scheduledTime)),
      },
    })
    return NextResponse.json(view({ ...appointment, status: updated.status }))
  } catch (error) {
    logger.error({ err: error }, 'Error checking in by code:')
    return NextResponse.json({ error: await translateError('Failed to check in') }, { status: 500 })
  }
}
