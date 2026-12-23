// @ts-nocheck
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/prisma', () => import('../__mocks__/prisma'))
vi.mock('@/lib/api-helpers', () => ({ requireAuthAndRole: vi.fn() }))

import { GET } from '@/app/api/patients/[id]/timeline/route'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { prisma } from '@/lib/prisma'
import { timelinePeriod } from '@/lib/timeline'

const SOURCES = [
  'appointment',
  'chair',
  'treatment',
  'treatmentPlan',
  'prescription',
  'labOrder',
  'patientNote',
  'invoice',
  'document',
  'sMSLog',
  'emailLog',
]
const get = async (query = '') => {
  const res = await GET(new Request(`http://localhost/api/patients/p1/timeline${query}`), {
    params: Promise.resolve({ id: 'p1' }),
  })
  return { status: res.status, body: await res.json() }
}
const as = (role) =>
  vi.mocked(requireAuthAndRole).mockResolvedValue({
    error: null,
    hospitalId: 'h1',
    user: { id: 'u1', role },
  })
const doctor = { firstName: 'Jane', lastName: 'Smith' }

beforeEach(() => {
  vi.resetAllMocks()
  as('DOCTOR')
  for (const name of SOURCES) prisma[name].findMany.mockResolvedValue([])
  prisma.medicalHistory.findUnique.mockResolvedValue(null)
  prisma.hospital.findUnique.mockResolvedValue({ timezone: 'Asia/Dhaka' })
  prisma.patient.findFirst.mockResolvedValue({ id: 'p1', createdAt: new Date('2024-01-01') })
})

describe('GET /api/patients/[id]/timeline', () => {
  it('needs a signed-in user', async () => {
    vi.mocked(requireAuthAndRole).mockResolvedValue({
      error: Response.json({ error: 'Unauthorized' }, { status: 401 }),
      hospitalId: null,
    })
    expect((await get()).status).toBe(401)
  })

  it('does not show a patient of another clinic', async () => {
    prisma.patient.findFirst.mockResolvedValue(null)
    const { status, body } = await get()
    expect(status).toBe(404)
    expect(body.error).toBe('Patient not found')
  })

  it('puts everything in one list, newest first', async () => {
    prisma.appointment.findMany.mockResolvedValue([
      {
        id: 'a1',
        scheduledDate: new Date('2024-06-10'),
        scheduledTime: '09:30',
        appointmentType: 'CHECK_UP',
        chiefComplaint: 'Checkup',
        status: 'COMPLETED',
        chairNumber: 2,
        doctor,
      },
    ])
    prisma.chair.findMany.mockResolvedValue([{ number: 2, name: 'Room 2' }])
    prisma.treatment.findMany.mockResolvedValue([
      {
        id: 't1',
        createdAt: new Date('2024-06-01'),
        endTime: new Date('2024-06-12'),
        status: 'COMPLETED',
        toothNumbers: '16',
        procedure: { name: 'Filling' },
        doctor,
      },
    ])
    prisma.invoice.findMany.mockResolvedValue([
      {
        id: 'i1',
        invoiceNo: 'INV1',
        totalAmount: 500,
        status: 'PAID',
        createdAt: new Date('2024-06-13'),
        payments: [
          {
            id: 'y1',
            amount: 500,
            paymentMethod: 'CASH',
            status: 'COMPLETED',
            paymentDate: new Date('2024-06-14'),
          },
        ],
      },
    ])
    const { body } = await get()
    expect(body.events.map((e) => e.kind)).toEqual([
      'payment',
      'invoice',
      'performed',
      'visit',
      'registered',
    ])
    expect(body.total).toBe(5)
    expect(body.events[2]).toMatchObject({ name: 'Filling', teeth: '16', by: 'Jane Smith' })
    // Half past nine in Dhaka.
    expect(body.events[3]).toMatchObject({
      date: '2024-06-10T03:30:00.000Z',
      place: 'Room 2',
      with: 'Jane Smith',
    })
  })

  it('reads only what the filter asks for', async () => {
    prisma.document.findMany.mockResolvedValue([
      { id: 'd1', createdAt: new Date(), documentType: 'XRAY', originalName: 'x.jpg' },
    ])
    const { body } = await get('?category=documents')
    expect(body.events).toHaveLength(1)
    expect(body.events[0]).toMatchObject({ kind: 'document', name: 'x.jpg' })
    expect(prisma.appointment.findMany).not.toHaveBeenCalled()
    expect(prisma.invoice.findMany).not.toHaveBeenCalled()
  })

  it('counts a planned treatment as completed when its treatment ended', async () => {
    prisma.treatmentPlan.findMany.mockResolvedValue([
      {
        id: 'pl1',
        title: 'Root canal and crown',
        createdAt: new Date('2024-05-01'),
        items: [
          {
            id: 'x1',
            toothNumbers: '36',
            updatedAt: new Date('2024-07-01'),
            procedure: { name: 'Root canal' },
            treatment: { endTime: new Date('2024-06-01'), doctor },
          },
        ],
      },
    ])
    const { body } = await get('?category=treatments')
    expect(body.events.map((e) => [e.kind, e.date.slice(0, 10)])).toEqual([
      ['planItemDone', '2024-06-01'],
      ['planCreated', '2024-05-01'],
    ])
  })

  it('keeps notes and messages from the other roles, and never shows what an SMS said', async () => {
    prisma.sMSLog.findMany.mockResolvedValue([
      { id: 's1', createdAt: new Date(), sentAt: null, status: 'SENT', message: 'Code 123456' },
    ])
    const { body } = await get('?category=communications')
    expect(body.events).toHaveLength(1)
    expect(JSON.stringify(body)).not.toContain('123456')

    as('LAB_TECH')
    expect((await get('?category=communications')).body.events).toEqual([])
    expect((await get('?category=notes')).body.events).toEqual([])
    expect(prisma.patientNote.findMany).not.toHaveBeenCalled()
  })

  it('gives a page at a time', async () => {
    prisma.document.findMany.mockResolvedValue(
      [1, 2, 3].map((n) => ({
        id: `d${n}`,
        createdAt: new Date(2024, 5, n),
        documentType: 'OTHER',
        originalName: `${n}`,
      }))
    )
    const { body } = await get('?category=documents&limit=2&offset=1')
    expect(body.events.map((e) => e.name)).toEqual(['2', '1'])
    expect(body).toMatchObject({ total: 3, hasMore: false })
  })
})

describe('timelinePeriod', () => {
  it('groups days by how long ago they were', () => {
    const today = '2026-12-23'
    expect(timelinePeriod('2026-12-24', today)).toBe('ahead')
    expect(timelinePeriod('2026-12-23', today)).toBe('today')
    expect(timelinePeriod('2026-12-17', today)).toBe('week')
    expect(timelinePeriod('2026-12-01', today)).toBe('month')
    expect(timelinePeriod('2026-10-01', today)).toBe('earlier')
  })
})
