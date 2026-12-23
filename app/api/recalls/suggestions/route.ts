import { NextRequest, NextResponse } from 'next/server'

import { prisma } from '@/lib/prisma'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'
import { addDays, clinicNow, FREED_STATUSES, toDateKey, toUTCDate } from '@/lib/schedule'

const MONTHS = 6
const LIMIT = 50

/**
 * GET /api/recalls/suggestions: patients worth calling back: a follow-up that
 * a treatment asked for, or no visit for six months. Not those with a visit
 * ahead, or a recall that is open or was dealt with in that time.
 */
export async function GET() {
  const { error, hospitalId } = await requireAuthAndRole()
  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  try {
    const clinic = await prisma.hospital.findUnique({
      where: { id: hospitalId },
      select: { timezone: true },
    })
    const today = clinicNow(clinic?.timezone).date
    const cutoffDate = toUTCDate(today)
    cutoffDate.setUTCMonth(cutoffDate.getUTCMonth() - MONTHS)
    const select = {
      id: true,
      patientId: true,
      firstName: true,
      lastName: true,
      phone: true,
      email: true,
    }
    const uncalled = {
      isActive: true,
      recalls: {
        none: {
          OR: [
            { status: { in: ['OPEN' as const, 'BOOKED' as const] } },
            { updatedAt: { gte: cutoffDate } },
          ],
        },
      },
      appointments: {
        none: {
          scheduledDate: { gte: toUTCDate(today) },
          status: { notIn: [...FREED_STATUSES, 'COMPLETED' as const] },
        },
      },
    }

    const [followUps, lapsed] = await Promise.all([
      prisma.treatment.findMany({
        where: {
          hospitalId,
          followUpRequired: true,
          followUpDate: { gte: cutoffDate, lte: toUTCDate(addDays(today, 30)) },
          patient: uncalled,
        },
        select: { followUpDate: true, patient: { select } },
        orderBy: { followUpDate: 'asc' },
        take: LIMIT,
      }),
      prisma.patient.findMany({
        where: {
          hospitalId,
          ...uncalled,
          AND: [
            { appointments: { some: { status: 'COMPLETED' } } },
            {
              appointments: {
                none: { status: 'COMPLETED', scheduledDate: { gte: cutoffDate } },
              },
            },
          ],
        },
        select: {
          ...select,
          appointments: {
            where: { status: 'COMPLETED' },
            select: { scheduledDate: true },
            orderBy: { scheduledDate: 'desc' },
            take: 1,
          },
        },
        take: LIMIT,
      }),
    ])
    const suggestions = [
      ...followUps.map((f) => ({
        patient: f.patient,
        reason: 'FOLLOW_UP',
        date: toDateKey(f.followUpDate!),
      })),
      ...lapsed.map(({ appointments, ...patient }) => ({
        patient,
        reason: 'CHECK_UP',
        date: toDateKey(appointments[0].scheduledDate),
      })),
    ]
    const seen = new Set<string>()
    return NextResponse.json({
      today,
      suggestions: suggestions.filter((s) => !seen.has(s.patient.id) && seen.add(s.patient.id)),
    })
  } catch (error) {
    logger.error({ err: error }, 'Error loading recall suggestions:')
    return NextResponse.json(
      { error: await translateError('Failed to load the recalls') },
      { status: 500 }
    )
  }
}
