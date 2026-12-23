import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'
import { generateTreatmentNo } from '@/lib/clinical-numbers'
import { isTooth, parseTeeth } from '@/lib/teeth'
import { finishPlans } from '@/lib/visit-links'

type Params = { params: Promise<{ id: string }> }

const performedSchema = z.union([
  z.object({ planItemId: z.string().min(1), doctorId: z.string().min(1) }),
  z.object({
    procedureId: z.string().min(1),
    doctorId: z.string().min(1),
    // Without any, it is for the whole mouth.
    teeth: z.array(z.number().refine(isTooth)).max(52),
  }),
])

/**
 * POST /api/patients/[id]/performed: records work as done now, one treatment
 * per tooth at the catalogue price, or a planned procedure at the plan's price.
 */
export async function POST(request: NextRequest, { params }: Params) {
  const { error, hospitalId } = await requireAuthAndRole(['ADMIN', 'DOCTOR'])
  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  try {
    const { id: patientId } = await params
    const parsed = performedSchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) {
      return NextResponse.json(
        { error: await translateError('Patient, procedure, and doctor are required') },
        { status: 400 }
      )
    }
    const data = parsed.data
    const [patient, doctor] = await Promise.all([
      prisma.patient.findFirst({ where: { id: patientId, hospitalId } }),
      prisma.staff.findFirst({ where: { id: data.doctorId, hospitalId, isActive: true } }),
    ])
    if (!patient) {
      return NextResponse.json(
        { error: await translateError('Patient not found') },
        { status: 404 }
      )
    }
    if (!doctor) {
      return NextResponse.json({ error: await translateError('Doctor not found') }, { status: 404 })
    }
    const now = new Date()
    const base = {
      hospitalId,
      patientId,
      doctorId: doctor.id,
      status: 'COMPLETED' as const,
      startTime: now,
      endTime: now,
    }

    if ('planItemId' in data) {
      const item = await prisma.treatmentPlanItem.findFirst({
        where: { id: data.planItemId, treatmentPlan: { hospitalId, patientId } },
        include: { treatmentPlan: true },
      })
      if (!item) {
        return NextResponse.json(
          { error: await translateError('Planned procedure not found') },
          { status: 404 }
        )
      }
      if (item.treatmentPlan.status !== 'IN_PROGRESS') {
        return NextResponse.json(
          { error: await translateError('Start the plan before marking its procedures done') },
          { status: 409 }
        )
      }
      const done = await prisma.$transaction(async (tx) => {
        // Claimed first, so that two clicks record it once.
        const { count } = await tx.treatmentPlanItem.updateMany({
          where: { id: item.id, treatmentId: null, status: { notIn: ['COMPLETED', 'CANCELLED'] } },
          data: { status: 'COMPLETED' },
        })
        if (count === 0) return false
        const treatment = await tx.treatment.create({
          data: {
            ...base,
            treatmentNo: await generateTreatmentNo(tx, hospitalId),
            procedureId: item.procedureId,
            appointmentId: item.appointmentId,
            toothNumbers: item.toothNumbers,
            cost: item.estimatedCost,
          },
        })
        await tx.treatmentPlanItem.update({
          where: { id: item.id },
          data: { treatmentId: treatment.id },
        })
        await finishPlans(tx, { id: item.id })
        return true
      })
      if (!done) {
        return NextResponse.json(
          { error: await translateError('A planned procedure is already booked or done') },
          { status: 409 }
        )
      }
      return NextResponse.json({ created: 1 }, { status: 201 })
    }

    const procedure = await prisma.procedure.findFirst({
      where: { id: data.procedureId, hospitalId },
    })
    if (!procedure) {
      return NextResponse.json(
        { error: await translateError('Procedure not found') },
        { status: 404 }
      )
    }
    const teeth = parseTeeth(data.teeth.join(' '))
    const places = teeth.length > 0 ? teeth.map(String) : [null]
    await prisma.$transaction(async (tx) => {
      for (const toothNumbers of places) {
        await tx.treatment.create({
          data: {
            ...base,
            treatmentNo: await generateTreatmentNo(tx, hospitalId),
            procedureId: procedure.id,
            toothNumbers,
            cost: procedure.basePrice,
          },
        })
      }
    })
    return NextResponse.json({ created: places.length }, { status: 201 })
  } catch (error) {
    logger.error({ err: error }, 'Error recording performed treatment:')
    return NextResponse.json(
      { error: await translateError('Failed to create treatment') },
      { status: 500 }
    )
  }
}
