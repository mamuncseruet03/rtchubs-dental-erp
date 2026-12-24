import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'
import { generatePlanNumber } from '@/lib/clinical-numbers'
import { isTooth, parseTeeth } from '@/lib/teeth'

type Params = { params: Promise<{ id: string }> }

const itemsSchema = z.object({
  // Without one, a new plan is started.
  planId: z.string().min(1).nullish(),
  title: z.string().trim().min(1).max(190).optional(),
  procedureId: z.string().min(1),
  teeth: z.array(z.number().refine(isTooth)).max(52),
})

/** Once a patient has agreed to a plan, it is changed on its own page. */
const OPEN = { status: { in: ['DRAFT' as const, 'PROPOSED' as const] }, consentGiven: false }

/** POST /api/patients/[id]/plan-items: plans a procedure, once for each tooth. */
export async function POST(request: NextRequest, { params }: Params) {
  const { error, hospitalId } = await requireAuthAndRole(['ADMIN', 'DOCTOR'])
  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  try {
    const { id: patientId } = await params
    const parsed = itemsSchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) {
      return NextResponse.json(
        { error: await translateError('Choose a procedure and its teeth') },
        { status: 400 }
      )
    }
    const { planId, title, procedureId } = parsed.data
    const [patient, procedure, plan] = await Promise.all([
      prisma.patient.findFirst({ where: { id: patientId, hospitalId } }),
      prisma.procedure.findFirst({ where: { id: procedureId, hospitalId } }),
      planId
        ? prisma.treatmentPlan.findFirst({
            where: { id: planId, hospitalId, patientId, ...OPEN },
            include: { items: { select: { priority: true } } },
          })
        : null,
    ])
    if (!patient) {
      return NextResponse.json(
        { error: await translateError('Patient not found') },
        { status: 404 }
      )
    }
    if (!procedure) {
      return NextResponse.json(
        { error: await translateError('Procedure not found') },
        { status: 404 }
      )
    }
    if (planId && !plan) {
      return NextResponse.json(
        { error: await translateError('This plan can no longer be added to from the chart') },
        { status: 409 }
      )
    }
    const teeth = parseTeeth(parsed.data.teeth.join(' '))
    const places = teeth.length > 0 ? teeth.map(String) : [null]
    const first = Math.max(0, ...(plan?.items.map((i) => i.priority) ?? [])) + 1
    const items = places.map((toothNumbers, i) => ({
      procedureId,
      toothNumbers,
      priority: first + i,
      estimatedCost: procedure.basePrice,
    }))
    const cost = Number(procedure.basePrice) * places.length
    const minutes = procedure.defaultDuration * places.length
    const saved = plan
      ? await prisma.treatmentPlan.update({
          where: { id: plan.id },
          data: {
            estimatedCost: { increment: cost },
            estimatedDuration: (plan.estimatedDuration ?? 0) + minutes,
            items: { create: items },
          },
        })
      : await prisma.treatmentPlan.create({
          data: {
            hospitalId,
            patientId,
            planNumber: await generatePlanNumber(prisma, hospitalId),
            title: title ?? procedure.name,
            estimatedCost: cost,
            estimatedDuration: minutes,
            items: { create: items },
          },
        })
    return NextResponse.json({ planId: saved.id }, { status: 201 })
  } catch (error) {
    logger.error({ err: error }, 'Error planning procedure:')
    return NextResponse.json(
      { error: await translateError('Failed to update treatment plan') },
      { status: 500 }
    )
  }
}

/** DELETE /api/patients/[id]/plan-items?itemId: takes a procedure off its plan. */
export async function DELETE(request: NextRequest, { params }: Params) {
  const { error, hospitalId } = await requireAuthAndRole(['ADMIN', 'DOCTOR'])
  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  try {
    const { id: patientId } = await params
    const item = await prisma.treatmentPlanItem.findFirst({
      where: {
        id: request.nextUrl.searchParams.get('itemId') ?? '',
        status: 'PENDING',
        treatmentPlan: { hospitalId, patientId, ...OPEN },
      },
      include: { treatmentPlan: true, procedure: true },
    })
    if (!item) {
      return NextResponse.json(
        { error: await translateError('This procedure can no longer be removed from the chart') },
        { status: 409 }
      )
    }
    const { treatmentPlan: plan, procedure } = item
    await prisma.$transaction([
      prisma.treatmentPlanItem.delete({ where: { id: item.id } }),
      prisma.treatmentPlan.update({
        where: { id: plan.id },
        data: {
          estimatedCost: { decrement: item.estimatedCost },
          estimatedDuration: Math.max(0, (plan.estimatedDuration ?? 0) - procedure.defaultDuration),
        },
      }),
    ])
    return NextResponse.json({ success: true })
  } catch (error) {
    logger.error({ err: error }, 'Error removing planned procedure:')
    return NextResponse.json(
      { error: await translateError('Failed to update treatment plan') },
      { status: 500 }
    )
  }
}
