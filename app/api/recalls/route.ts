import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'
import { clinicNow, FREED_STATUSES, isDate, toDateKey, toUTCDate } from '@/lib/schedule'
import { recallClinicFields, recallText, whatsappNumber } from '@/lib/recalls'

const recallSchema = z.object({
  patientId: z.string().min(1),
  reason: z.enum(['CHECK_UP', 'CLEANING', 'FOLLOW_UP', 'TREATMENT', 'OTHER']),
  dueDate: z.string().refine(isDate),
  notes: z.string().trim().max(190).nullish(),
})

/** GET /api/recalls[?closed=1]: open and booked recalls by due date, or past ones. */
export async function GET(request: NextRequest) {
  const { error, hospitalId } = await requireAuthAndRole()
  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  try {
    const patientId = request.nextUrl.searchParams.get('patientId')
    const closed = request.nextUrl.searchParams.get('closed') === '1'
    const clinic = await prisma.hospital.findUniqueOrThrow({
      where: { id: hospitalId },
      select: { ...recallClinicFields, timezone: true },
    })
    const today = clinicNow(clinic.timezone).date
    const recalls = await prisma.recall.findMany({
      where: {
        hospitalId,
        // One patient's are shown whole, with what was done before.
        ...(patientId
          ? { patientId }
          : { status: { in: closed ? ['DONE', 'DISMISSED'] : ['OPEN', 'BOOKED'] } }),
      },
      include: {
        patient: {
          select: {
            id: true,
            patientId: true,
            firstName: true,
            lastName: true,
            phone: true,
            email: true,
            appointments: {
              where: {
                scheduledDate: { gte: toUTCDate(today) },
                status: { notIn: [...FREED_STATUSES, 'COMPLETED'] },
              },
              select: { scheduledDate: true },
              orderBy: { scheduledDate: 'asc' },
              take: 1,
            },
          },
        },
      },
      orderBy: closed ? { updatedAt: 'desc' } : { dueDate: 'asc' },
      take: closed ? 100 : 500,
    })
    return NextResponse.json({
      today,
      recalls: recalls.map(({ patient: { appointments, ...patient }, ...r }) => ({
        id: r.id,
        reason: r.reason,
        dueDate: toDateKey(r.dueDate),
        notes: r.notes,
        status: r.status,
        lastRemindedAt: r.lastRemindedAt,
        remindError: r.remindError,
        patient,
        nextVisit: appointments[0] ? toDateKey(appointments[0].scheduledDate) : null,
        whatsapp: whatsappNumber(patient.phone, clinic.country),
        ...recallText(clinic, patient.firstName),
      })),
    })
  } catch (error) {
    logger.error({ err: error }, 'Error loading recalls:')
    return NextResponse.json(
      { error: await translateError('Failed to load the recalls') },
      { status: 500 }
    )
  }
}

/** POST /api/recalls: asks for a patient to be called back on a date. */
export async function POST(request: NextRequest) {
  const { error, hospitalId } = await requireAuthAndRole(['ADMIN', 'DOCTOR', 'RECEPTIONIST'])
  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  try {
    const parsed = recallSchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) {
      return NextResponse.json(
        { error: await translateError('A recall needs a patient, a reason and a date') },
        { status: 400 }
      )
    }
    const { patientId, reason, dueDate, notes } = parsed.data
    const patient = await prisma.patient.findFirst({ where: { id: patientId, hospitalId } })
    if (!patient) {
      return NextResponse.json(
        { error: await translateError('Patient not found') },
        { status: 404 }
      )
    }
    const recall = await prisma.recall.create({
      data: { hospitalId, patientId, reason, dueDate: toUTCDate(dueDate), notes: notes || null },
    })
    return NextResponse.json({ id: recall.id }, { status: 201 })
  } catch (error) {
    logger.error({ err: error }, 'Error creating recall:')
    return NextResponse.json(
      { error: await translateError('Failed to save the recall') },
      { status: 500 }
    )
  }
}
