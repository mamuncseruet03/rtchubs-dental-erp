import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { Prisma } from '@/lib/generated/prisma/client'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'

const flag = z.boolean()
// Those without @db.Text in the schema hold 191 characters.
const short = z.string().trim().max(190).nullable()
const long = z.string().trim().max(5_000).nullable()

const historySchema = z
  .object({
    hasAllergies: flag,
    drugAllergies: long,
    foodAllergies: short,
    materialAllergies: short,
    hasDiabetes: flag,
    diabetesType: short,
    hasHypertension: flag,
    hasHeartDisease: flag,
    heartCondition: short,
    hasBleedingDisorder: flag,
    hasAsthma: flag,
    hasThyroid: flag,
    thyroidType: short,
    hasHepatitis: flag,
    hepatitisType: short,
    hasHiv: flag,
    hasEpilepsy: flag,
    isPregnant: flag,
    otherConditions: long,
    currentMedications: long,
    additionalNotes: long,
  })
  .partial()

/** PUT /api/patients/[id]/medical-history: records or corrects the history. */
export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, hospitalId } = await requireAuthAndRole(['ADMIN', 'DOCTOR', 'RECEPTIONIST'])
  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  try {
    const parsed = historySchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) {
      return NextResponse.json(
        { error: await translateError('Check the medical history: a text is too long') },
        { status: 400 }
      )
    }
    const patient = await prisma.patient.findFirst({
      where: { id: (await params).id, hospitalId },
      select: { id: true },
    })
    if (!patient) {
      return NextResponse.json(
        { error: await translateError('Patient not found') },
        { status: 404 }
      )
    }
    await prisma.$transaction([
      prisma.medicalHistory.upsert({
        where: { patientId: patient.id },
        update: parsed.data,
        create: { patientId: patient.id, ...parsed.data },
      }),
      // The cached AI summary was written from the old history.
      prisma.patient.update({
        where: { id: patient.id },
        data: { aiSummary: Prisma.JsonNull, aiSummaryAt: null },
      }),
    ])
    return NextResponse.json({ success: true })
  } catch (error) {
    logger.error({ err: error }, 'Error saving medical history:')
    return NextResponse.json(
      { error: await translateError('Failed to save the medical history') },
      { status: 500 }
    )
  }
}
