import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requirePatientAuth } from '@/lib/patient-auth'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'

/**
 * GET: The patient's clinic details (name, address, contact, currency).
 * Used for the clinic header on invoice PDFs and the app's clinic card.
 */
export async function GET(req: NextRequest) {
  const { error, patient } = await requirePatientAuth(req)
  if (error) return error

  try {
    const clinic = await prisma.hospital.findUnique({
      where: { id: patient!.hospitalId },
      select: {
        name: true,
        tagline: true,
        phone: true,
        email: true,
        address: true,
        city: true,
        state: true,
        pincode: true,
        gstNumber: true,
        currency: true,
      },
    })
    return NextResponse.json({ clinic })
  } catch (err: unknown) {
    logger.error({ err }, 'Patient clinic error:')
    return NextResponse.json({ error: await translateError('Failed to load clinic') }, { status: 500 })
  }
}
