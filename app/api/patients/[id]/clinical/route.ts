import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'
import { clinicNow, FREED_STATUSES, toDateKey, toUTCDate } from '@/lib/schedule'

type Params = { params: Promise<{ id: string }> }

/**
 * GET /api/patients/[id]/clinical: what the patient page shows around the
 * tooth chart: findings, planned and performed work, plans, visits, balance.
 */
export async function GET(_: NextRequest, { params }: Params) {
  const { error, hospitalId } = await requireAuthAndRole()
  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  try {
    const { id: patientId } = await params
    const patient = await prisma.patient.findFirst({
      where: { id: patientId, hospitalId },
      select: { hospital: { select: { timezone: true } } },
    })
    if (!patient) {
      return NextResponse.json(
        { error: await translateError('Patient not found') },
        { status: 404 }
      )
    }
    const today = toUTCDate(clinicNow(patient.hospital.timezone).date)
    const doctor = { select: { id: true, firstName: true, lastName: true } }
    const [findings, plans, treatments, procedures, doctors, next, last, balance] =
      await Promise.all([
        prisma.dentalChartEntry.findMany({
          where: { hospitalId, patientId },
          orderBy: { diagnosedDate: 'desc' },
        }),
        prisma.treatmentPlan.findMany({
          where: { hospitalId, patientId },
          select: {
            id: true,
            planNumber: true,
            title: true,
            status: true,
            estimatedCost: true,
            createdAt: true,
            consentDate: true,
            items: {
              select: {
                id: true,
                toothNumbers: true,
                status: true,
                estimatedCost: true,
                treatmentId: true,
                updatedAt: true,
                procedure: { select: { name: true, category: true } },
              },
              orderBy: { priority: 'asc' },
            },
          },
          orderBy: { createdAt: 'desc' },
        }),
        prisma.treatment.findMany({
          where: { hospitalId, patientId, status: { not: 'CANCELLED' } },
          select: {
            id: true,
            treatmentNo: true,
            toothNumbers: true,
            status: true,
            cost: true,
            endTime: true,
            createdAt: true,
            procedure: { select: { name: true, category: true } },
            doctor,
          },
          orderBy: { createdAt: 'desc' },
        }),
        prisma.procedure.findMany({
          where: { hospitalId, isActive: true },
          select: { id: true, name: true, category: true, basePrice: true },
          orderBy: { code: 'asc' },
        }),
        prisma.staff.findMany({
          where: { hospitalId, isActive: true, user: { role: 'DOCTOR' } },
          select: { id: true, firstName: true, lastName: true },
          orderBy: { firstName: 'asc' },
        }),
        prisma.appointment.findFirst({
          where: {
            hospitalId,
            patientId,
            scheduledDate: { gte: today },
            status: { notIn: [...FREED_STATUSES, 'COMPLETED'] },
          },
          include: { doctor },
          orderBy: [{ scheduledDate: 'asc' }, { scheduledTime: 'asc' }],
        }),
        prisma.appointment.findFirst({
          where: { hospitalId, patientId, status: 'COMPLETED' },
          include: { doctor },
          orderBy: [{ scheduledDate: 'desc' }, { scheduledTime: 'desc' }],
        }),
        prisma.invoice.aggregate({
          where: { hospitalId, patientId, status: { notIn: ['DRAFT', 'CANCELLED', 'REFUNDED'] } },
          _sum: { totalAmount: true, paidAmount: true, balanceAmount: true },
        }),
      ])
    const visit = (a: typeof next) =>
      a && {
        id: a.id,
        date: toDateKey(a.scheduledDate),
        time: a.scheduledTime,
        reason: a.chiefComplaint,
        type: a.appointmentType,
        doctor: a.doctor,
      }
    return NextResponse.json({
      findings,
      plans,
      treatments,
      procedures,
      doctors,
      nextVisit: visit(next),
      lastVisit: visit(last),
      balance: {
        billed: Number(balance._sum.totalAmount ?? 0),
        paid: Number(balance._sum.paidAmount ?? 0),
        due: Number(balance._sum.balanceAmount ?? 0),
      },
    })
  } catch (error) {
    logger.error({ err: error }, 'Error loading clinical record:')
    return NextResponse.json(
      { error: await translateError('Failed to load the clinical record') },
      { status: 500 }
    )
  }
}
