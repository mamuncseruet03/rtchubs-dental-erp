import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'

type Params = { params: Promise<{ id: string }> }

const FIELDS = {
  smsEnabled: true,
  emailEnabled: true,
  whatsappEnabled: true,
  appointmentReminders: true,
  paymentReminders: true,
  promotionalMessages: true,
  birthdayWishes: true,
}
const preferencesSchema = z
  .object(
    Object.fromEntries(Object.keys(FIELDS).map((key) => [key, z.boolean()])) as Record<
      keyof typeof FIELDS,
      z.ZodBoolean
    >
  )
  .partial()

/** GET /api/patients/[id]/preferences: which messages may reach the patient. */
export async function GET(_: NextRequest, { params }: Params) {
  const { error, hospitalId } = await requireAuthAndRole(['ADMIN', 'DOCTOR', 'RECEPTIONIST'])
  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  try {
    const patient = await prisma.patient.findFirst({ where: { id: (await params).id, hospitalId } })
    if (!patient) {
      return NextResponse.json(
        { error: await translateError('Patient not found') },
        { status: 404 }
      )
    }
    const saved = await prisma.patientCommunicationPreference.findUnique({
      where: { patientId: patient.id },
      select: FIELDS,
    })
    // Without a record the defaults apply: all but WhatsApp.
    return NextResponse.json(saved ?? { ...FIELDS, whatsappEnabled: false })
  } catch (error) {
    logger.error({ err: error }, 'Error loading message preferences:')
    return NextResponse.json(
      { error: await translateError('Failed to load the message preferences') },
      { status: 500 }
    )
  }
}

export async function PUT(request: NextRequest, { params }: Params) {
  const { error, hospitalId } = await requireAuthAndRole(['ADMIN', 'DOCTOR', 'RECEPTIONIST'])
  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  try {
    const parsed = preferencesSchema.safeParse(await request.json().catch(() => null))
    const patient = await prisma.patient.findFirst({ where: { id: (await params).id, hospitalId } })
    if (!parsed.success || !patient) {
      return NextResponse.json(
        { error: await translateError('Patient not found') },
        { status: 404 }
      )
    }
    await prisma.patientCommunicationPreference.upsert({
      where: { patientId: patient.id },
      update: parsed.data,
      create: { patientId: patient.id, ...parsed.data },
    })
    return NextResponse.json({ success: true })
  } catch (error) {
    logger.error({ err: error }, 'Error saving message preferences:')
    return NextResponse.json(
      { error: await translateError('Failed to save the message preferences') },
      { status: 500 }
    )
  }
}
