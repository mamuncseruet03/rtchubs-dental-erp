import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requirePatientAuth } from '@/lib/patient-auth'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'

/**
 * GET: Patient notifications, derived from the patient's own records
 * (upcoming / cancelled visits, unpaid bills, new prescriptions, forms to fill).
 * Nothing is stored; the app keeps its own "last seen" time to show the badge.
 */
export async function GET(req: NextRequest) {
  const { error, patient } = await requirePatientAuth(req)
  if (error) return error

  try {
    const hospitalId = patient!.hospitalId
    const patientId = patient!.id
    const now = new Date()
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    const in3Days = new Date(startOfToday.getTime() + 4 * 86400000)
    const weekAgo = new Date(now.getTime() - 7 * 86400000)
    const twoWeeksAgo = new Date(now.getTime() - 14 * 86400000)

    const [upcoming, cancelled, invoices, prescriptions] = await Promise.all([
      prisma.appointment.findMany({
        where: {
          patientId,
          hospitalId,
          status: { in: ['SCHEDULED', 'CONFIRMED'] },
          scheduledDate: { gte: startOfToday, lt: in3Days },
        },
        include: { doctor: { select: { firstName: true, lastName: true } } },
        orderBy: { scheduledDate: 'asc' },
        take: 10,
      }),
      prisma.appointment.findMany({
        where: { patientId, hospitalId, status: 'CANCELLED', cancelledAt: { gte: weekAgo } },
        orderBy: { cancelledAt: 'desc' },
        take: 5,
      }),
      prisma.invoice.findMany({
        where: {
          patientId,
          hospitalId,
          status: { in: ['PENDING', 'PARTIALLY_PAID', 'OVERDUE'] as any },
        },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
      prisma.prescription.findMany({
        where: { patientId, hospitalId, createdAt: { gte: twoWeeksAgo } },
        include: { doctor: { select: { firstName: true, lastName: true } } },
        orderBy: { createdAt: 'desc' },
        take: 5,
      }),
    ])

    const items: Array<{
      id: string
      type: string
      title: string
      message: string
      createdAt: string
      link: string
    }> = []

    for (const a of upcoming) {
      items.push({
        id: `appt-${a.id}`,
        type: 'appointment',
        title: 'Upcoming visit',
        message: `${a.scheduledDate.toISOString().slice(0, 10)} at ${a.scheduledTime} with Dr. ${a.doctor.firstName} ${a.doctor.lastName}`,
        createdAt: a.createdAt.toISOString(),
        link: '/p/appointments',
      })
    }
    for (const a of cancelled) {
      items.push({
        id: `cancel-${a.id}`,
        type: 'cancelled',
        title: 'Visit cancelled',
        message: `Your visit on ${a.scheduledDate.toISOString().slice(0, 10)} was cancelled.`,
        createdAt: (a.cancelledAt ?? a.updatedAt).toISOString(),
        link: '/p/appointments',
      })
    }
    for (const i of invoices) {
      items.push({
        id: `bill-${i.id}`,
        type: 'bill',
        title: 'Bill to pay',
        message: `${i.invoiceNo}: balance ${i.balanceAmount}`,
        createdAt: i.createdAt.toISOString(),
        link: `/p/bills/${i.id}`,
      })
    }
    for (const p of prescriptions) {
      items.push({
        id: `rx-${p.id}`,
        type: 'prescription',
        title: 'New prescription',
        message: `${p.prescriptionNo} from Dr. ${p.doctor.firstName} ${p.doctor.lastName}`,
        createdAt: p.createdAt.toISOString(),
        link: '/p/records',
      })
    }

    items.sort((x, y) => y.createdAt.localeCompare(x.createdAt))
    return NextResponse.json({ notifications: items })
  } catch (err: unknown) {
    logger.error({ err }, 'Patient notifications error:')
    return NextResponse.json({ error: await translateError('Failed to load notifications') }, { status: 500 })
  }
}
