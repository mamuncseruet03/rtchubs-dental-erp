import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requirePatientAuth } from '@/lib/patient-auth'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'
import { syncVisit } from '@/lib/visit-links'

/**
 * PATCH: Patient cancels one of their own upcoming appointments.
 * Body: { action: 'cancel', reason? }
 */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, patient } = await requirePatientAuth(req)
  if (error) return error

  try {
    const { id } = await params
    const body = (await req.json().catch(() => ({}))) as {
      action?: string
      reason?: string
      date?: string
      time?: string
    }

    if (body.action !== 'cancel' && body.action !== 'reschedule') {
      return NextResponse.json(
        { error: await translateError('Unsupported action') },
        { status: 400 }
      )
    }

    // Scoped to the signed-in patient: another patient's id finds nothing.
    const appointment = await prisma.appointment.findFirst({
      where: { id, patientId: patient!.id, hospitalId: patient!.hospitalId },
      select: { id: true, status: true },
    })
    if (!appointment) {
      return NextResponse.json(
        { error: await translateError('Appointment not found') },
        { status: 404 }
      )
    }
    if (!['SCHEDULED', 'CONFIRMED'].includes(appointment.status)) {
      return NextResponse.json(
        { error: await translateError('This appointment can no longer be cancelled') },
        { status: 400 }
      )
    }

    if (body.action === 'reschedule') {
      const { date, time } = body as { date?: string; time?: string }
      if (!date || !time || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return NextResponse.json(
          { error: await translateError('Date and time are required') },
          { status: 400 }
        )
      }
      const moved = await prisma.appointment.update({
        where: { id: appointment.id },
        data: { scheduledDate: new Date(date), scheduledTime: time, status: 'SCHEDULED' },
        select: { id: true, status: true, scheduledDate: true, scheduledTime: true },
      })
      return NextResponse.json({ success: true, appointment: moved })
    }

    const updated = await prisma.appointment.update({
      where: { id: appointment.id },
      data: {
        status: 'CANCELLED',
        cancelledAt: new Date(),
        cancellationReason: body.reason?.trim().slice(0, 300) || 'Cancelled by patient',
      },
      select: { id: true, status: true },
    })

    await syncVisit(prisma, updated.id, 'CANCELLED')

    return NextResponse.json({ success: true, appointment: updated })
  } catch (err: unknown) {
    logger.error({ err }, 'Patient cancel appointment error:')
    return NextResponse.json(
      { error: await translateError('Failed to cancel appointment') },
      { status: 500 }
    )
  }
}
