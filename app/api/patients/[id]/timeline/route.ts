import { NextRequest, NextResponse } from 'next/server'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { clinicInstant } from '@/lib/ics'
import prisma from '@/lib/prisma'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'
import { TIME_PATTERN, toDateKey } from '@/lib/schedule'
import { TIMELINE_CATEGORIES, type TimelineCategory, type TimelineEvent } from '@/lib/timeline'

const person = (p: { firstName: string; lastName: string } | null | undefined) =>
  p ? `${p.firstName} ${p.lastName}` : undefined

type Loader = (patientId: string, hospitalId: string) => Promise<TimelineEvent[]>

/** What happened with a patient, by the filter it is shown under. */
const LOAD: Record<TimelineCategory, Loader> = {
  async visits(patientId, hospitalId) {
    const [appointments, chairs, clinic] = await Promise.all([
      prisma.appointment.findMany({
        where: { patientId, hospitalId },
        include: { doctor: { select: { firstName: true, lastName: true } } },
      }),
      prisma.chair.findMany({ where: { hospitalId }, select: { number: true, name: true } }),
      prisma.hospital.findUnique({ where: { id: hospitalId }, select: { timezone: true } }),
    ])
    return appointments.map((a) => ({
      id: `visit-${a.id}`,
      category: 'visits',
      kind: 'visit',
      date: TIME_PATTERN.test(a.scheduledTime)
        ? clinicInstant(toDateKey(a.scheduledDate), a.scheduledTime, clinic?.timezone ?? null)
        : a.scheduledDate,
      name: a.chiefComplaint?.slice(0, 120) || undefined,
      visitType: a.appointmentType,
      status: a.status,
      with: person(a.doctor),
      place: a.chairNumber
        ? (chairs.find((c) => c.number === a.chairNumber)?.name ?? String(a.chairNumber))
        : undefined,
      href: `/appointments/${a.id}`,
    }))
  },

  async treatments(patientId, hospitalId) {
    const doctor = { select: { firstName: true, lastName: true } }
    const [treatments, plans, prescriptions, labOrders] = await Promise.all([
      prisma.treatment.findMany({
        where: { patientId, hospitalId },
        include: { procedure: { select: { name: true } }, doctor },
      }),
      prisma.treatmentPlan.findMany({
        where: { patientId, hospitalId },
        select: {
          id: true,
          title: true,
          createdAt: true,
          items: {
            where: { status: 'COMPLETED' },
            select: {
              id: true,
              toothNumbers: true,
              updatedAt: true,
              procedure: { select: { name: true } },
              treatment: { select: { endTime: true, doctor } },
            },
          },
        },
      }),
      prisma.prescription.findMany({ where: { patientId, hospitalId }, include: { doctor } }),
      prisma.labOrder.findMany({
        where: { patientId, hospitalId },
        include: { labVendor: { select: { name: true } } },
      }),
    ])
    return [
      ...treatments.map((x): TimelineEvent => ({
        id: `treatment-${x.id}`,
        category: 'treatments',
        kind: x.status === 'COMPLETED' ? 'performed' : 'treatment',
        date: (x.status === 'COMPLETED' && x.endTime) || x.createdAt,
        name: x.procedure.name,
        teeth: x.toothNumbers ?? undefined,
        status: x.status === 'COMPLETED' ? undefined : x.status,
        by: person(x.doctor),
        href: `/treatments/${x.id}`,
      })),
      ...plans.flatMap((plan): TimelineEvent[] => [
        {
          id: `plan-${plan.id}`,
          category: 'treatments',
          kind: 'planCreated',
          date: plan.createdAt,
          name: plan.title,
          href: `/treatments/plans/${plan.id}`,
        },
        ...plan.items.map((item): TimelineEvent => ({
          id: `item-${item.id}`,
          category: 'treatments',
          kind: 'planItemDone',
          date: item.treatment?.endTime ?? item.updatedAt,
          name: item.procedure.name,
          teeth: item.toothNumbers ?? undefined,
          by: person(item.treatment?.doctor),
          href: `/treatments/plans/${plan.id}`,
        })),
      ]),
      ...prescriptions.map((x): TimelineEvent => ({
        id: `prescription-${x.id}`,
        category: 'treatments',
        kind: 'prescription',
        date: x.createdAt,
        name: x.prescriptionNo,
        by: person(x.doctor),
        href: `/prescriptions/${x.id}`,
      })),
      ...labOrders.map((x): TimelineEvent => ({
        id: `lab-${x.id}`,
        category: 'treatments',
        kind: 'labOrder',
        date: x.createdAt,
        name: x.workType,
        place: x.labVendor?.name,
        href: `/lab/orders/${x.id}`,
      })),
    ]
  },

  async notes(patientId, hospitalId) {
    const notes = await prisma.patientNote.findMany({
      where: { patientId, hospitalId, deletedAt: null },
      include: { author: { select: { name: true } } },
    })
    return notes.map((n) => ({
      id: `note-${n.id}`,
      category: 'notes',
      kind: 'note',
      date: n.createdAt,
      noteType: n.type,
      text: n.body.length > 200 ? `${n.body.slice(0, 200)}…` : n.body,
      teeth: n.toothNumber ? String(n.toothNumber) : undefined,
      by: n.author?.name ?? undefined,
    }))
  },

  async financial(patientId, hospitalId) {
    const [invoices, plans] = await Promise.all([
      prisma.invoice.findMany({
        where: { patientId, hospitalId },
        select: {
          id: true,
          invoiceNo: true,
          totalAmount: true,
          status: true,
          createdAt: true,
          payments: true,
        },
      }),
      prisma.treatmentPlan.findMany({
        where: { patientId, hospitalId, consentDate: { not: null } },
        select: { id: true, planNumber: true, estimatedCost: true, consentDate: true },
      }),
    ])
    return [
      ...plans.map((plan): TimelineEvent => ({
        id: `estimate-${plan.id}`,
        category: 'financial',
        kind: 'estimateAccepted',
        date: plan.consentDate!,
        name: plan.planNumber,
        amount: Number(plan.estimatedCost),
        href: `/treatments/plans/${plan.id}`,
      })),
      ...invoices.flatMap((invoice): TimelineEvent[] => [
        {
          id: `invoice-${invoice.id}`,
          category: 'financial',
          kind: 'invoice',
          date: invoice.createdAt,
          name: invoice.invoiceNo,
          amount: Number(invoice.totalAmount),
          status: invoice.status,
          href: `/billing/invoices/${invoice.id}`,
        },
        ...invoice.payments.map((payment): TimelineEvent => ({
          id: `payment-${payment.id}`,
          category: 'financial',
          kind: 'payment',
          date: payment.paymentDate,
          name: invoice.invoiceNo,
          amount: Number(payment.amount),
          method: payment.paymentMethod,
          paymentStatus: payment.status === 'COMPLETED' ? undefined : payment.status,
          href: `/billing/invoices/${invoice.id}`,
        })),
      ]),
    ]
  },

  async medical(patientId) {
    const history = await prisma.medicalHistory.findUnique({
      where: { patientId },
      select: { id: true, updatedAt: true },
    })
    return history
      ? [
          {
            id: `medical-${history.id}`,
            category: 'medical',
            kind: 'medicalHistory',
            date: history.updatedAt,
            href: `/patients/${patientId}?tab=info`,
          },
        ]
      : []
  },

  async documents(patientId, hospitalId) {
    const documents = await prisma.document.findMany({
      where: { patientId, hospitalId, isArchived: false },
    })
    return documents.map((d) => ({
      id: `document-${d.id}`,
      category: 'documents',
      kind: 'document',
      date: d.createdAt,
      name: d.originalName,
      documentType: d.documentType,
      href: `/patients/${patientId}?tab=administration&view=documents`,
    }))
  },

  // That a message went out, not what an SMS said: it may hold a sign-in code.
  async communications(patientId, hospitalId) {
    const [texts, emails] = await Promise.all([
      prisma.sMSLog.findMany({
        where: { patientId, hospitalId },
        select: { id: true, createdAt: true, sentAt: true, status: true },
      }),
      prisma.emailLog.findMany({
        where: { patientId, hospitalId },
        select: { id: true, createdAt: true, sentAt: true, status: true, subject: true },
      }),
    ])
    return [
      ...texts.map((m): TimelineEvent => ({
        id: `sms-${m.id}`,
        category: 'communications',
        kind: 'sms',
        date: m.sentAt ?? m.createdAt,
        messageStatus: m.status,
      })),
      ...emails.map((m): TimelineEvent => ({
        id: `email-${m.id}`,
        category: 'communications',
        kind: 'email',
        date: m.sentAt ?? m.createdAt,
        name: m.subject,
        messageStatus: m.status,
      })),
    ]
  },
}

/**
 * GET /api/patients/[id]/timeline[?category&limit&offset]: what happened with
 * a patient, newest first.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, hospitalId, user } = await requireAuthAndRole()
  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  try {
    const { id } = await params
    const patient = await prisma.patient.findFirst({
      where: { id, hospitalId },
      select: { id: true, createdAt: true },
    })
    if (!patient) {
      return NextResponse.json(
        { error: await translateError('Patient not found') },
        { status: 404 }
      )
    }

    const { searchParams } = new URL(req.url)
    const number = (key: string, fallback: number) => {
      const value = parseInt(searchParams.get(key) ?? '')
      return value >= 0 ? value : fallback
    }
    const limit = number('limit', 50)
    const offset = number('offset', 0)
    const wanted = searchParams.get('category')

    // Notes and messages are not for every role (see the notes route).
    const isCare = ['ADMIN', 'DOCTOR', 'RECEPTIONIST'].includes(user?.role ?? '')
    const categories = TIMELINE_CATEGORIES.filter(
      (c) => (!wanted || c === wanted) && (isCare || (c !== 'notes' && c !== 'communications'))
    )
    const events = (await Promise.all(categories.map((c) => LOAD[c](id, hospitalId)))).flat()
    if (!wanted) {
      events.push({
        id: `registration-${id}`,
        category: 'visits',
        kind: 'registered',
        date: patient.createdAt,
      })
    }
    events.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())

    return NextResponse.json({
      success: true,
      events: events.slice(offset, offset + limit),
      total: events.length,
      hasMore: offset + limit < events.length,
    })
  } catch (error) {
    logger.error({ err: error }, 'Error fetching patient timeline:')
    return NextResponse.json(
      { error: await translateError('Failed to fetch timeline') },
      { status: 500 }
    )
  }
}
