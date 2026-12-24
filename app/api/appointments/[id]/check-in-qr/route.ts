import { NextRequest, NextResponse } from 'next/server'
import QRCode from 'qrcode'
import { prisma } from '@/lib/prisma'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'
import { CHECK_IN_MINUTES, createCheckInToken } from '@/lib/check-in-token'

/**
 * POST /api/appointments/[id]/check-in-qr: a QR code the patient scans to
 * check themselves in, valid for 15 minutes.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, hospitalId } = await requireAuthAndRole(['ADMIN', 'DOCTOR', 'RECEPTIONIST'])
  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  try {
    const { id } = await params
    const appointment = await prisma.appointment.findFirst({ where: { id, hospitalId } })
    if (!appointment) {
      return NextResponse.json(
        { error: await translateError('Appointment not found') },
        { status: 404 }
      )
    }
    if (!['SCHEDULED', 'CONFIRMED'].includes(appointment.status)) {
      return NextResponse.json(
        {
          error: await translateError('Cannot check in appointment with status: {status}', {
            status: appointment.status,
          }),
        },
        { status: 400 }
      )
    }
    const base = process.env.NEXTAUTH_URL || request.nextUrl.origin
    const url = new URL(`/check-in/${await createCheckInToken(id, hospitalId)}`, base).toString()
    const image = await QRCode.toDataURL(url, { width: 320, margin: 1 })
    return NextResponse.json({ url, image, minutes: CHECK_IN_MINUTES })
  } catch (error) {
    logger.error({ err: error }, 'Error creating check-in code:')
    return NextResponse.json(
      { error: await translateError('Failed to create the check-in code') },
      { status: 500 }
    )
  }
}
