import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'
import { isTooth } from '@/lib/teeth'

type Params = { params: Promise<{ id: string }> }

const noteSchema = z.object({
  type: z.enum(['ADMINISTRATIVE', 'DIAGNOSIS', 'TREATMENT', 'PLAN']),
  body: z.string().trim().min(1).max(10_000),
  toothNumber: z.number().refine(isTooth).nullish(),
  treatmentPlanId: z.string().min(1).nullish(),
})

/** GET /api/patients/[id]/notes[?planId]: newest first. */
export async function GET(request: NextRequest, { params }: Params) {
  const { error, hospitalId, user } = await requireAuthAndRole(['ADMIN', 'DOCTOR', 'RECEPTIONIST'])
  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  try {
    const planId = request.nextUrl.searchParams.get('planId')
    const notes = await prisma.patientNote.findMany({
      where: {
        patientId: (await params).id,
        hospitalId,
        deletedAt: null,
        ...(planId ? { treatmentPlanId: planId } : {}),
      },
      select: {
        id: true,
        type: true,
        body: true,
        toothNumber: true,
        createdAt: true,
        authorId: true,
        author: { select: { name: true } },
        treatmentPlan: { select: { id: true, title: true } },
        documents: {
          where: { isArchived: false },
          select: { id: true, originalName: true, filePath: true, fileType: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    })
    return NextResponse.json({
      notes: notes.map(({ authorId, author, ...note }) => ({
        ...note,
        author: author?.name ?? null,
        canChange: user?.role === 'ADMIN' || authorId === user?.id,
      })),
    })
  } catch (error) {
    logger.error({ err: error }, 'Error loading notes:')
    return NextResponse.json(
      { error: await translateError('Failed to load the notes') },
      { status: 500 }
    )
  }
}

/** POST /api/patients/[id]/notes: the front desk writes administrative ones only. */
export async function POST(request: NextRequest, { params }: Params) {
  const { error, hospitalId, user } = await requireAuthAndRole(['ADMIN', 'DOCTOR', 'RECEPTIONIST'])
  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  try {
    const { id: patientId } = await params
    const parsed = noteSchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) {
      return NextResponse.json(
        { error: await translateError('Write the note first') },
        { status: 400 }
      )
    }
    const { type, body, toothNumber, treatmentPlanId } = parsed.data
    if (user?.role === 'RECEPTIONIST' && type !== 'ADMINISTRATIVE') {
      return NextResponse.json({ error: await translateError('Forbidden') }, { status: 403 })
    }
    const patient = await prisma.patient.findFirst({
      where: {
        id: patientId,
        hospitalId,
        ...(treatmentPlanId ? { treatmentPlans: { some: { id: treatmentPlanId } } } : {}),
      },
    })
    if (!patient) {
      return NextResponse.json(
        { error: await translateError('Patient not found') },
        { status: 404 }
      )
    }
    const note = await prisma.patientNote.create({
      data: { hospitalId, patientId, authorId: user?.id, type, body, toothNumber, treatmentPlanId },
    })
    return NextResponse.json({ id: note.id }, { status: 201 })
  } catch (error) {
    logger.error({ err: error }, 'Error saving note:')
    return NextResponse.json(
      { error: await translateError('Failed to save the note') },
      { status: 500 }
    )
  }
}
