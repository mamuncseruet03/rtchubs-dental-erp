// @ts-nocheck
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@/lib/prisma', () => import('../__mocks__/prisma'))
vi.mock('@/lib/api-helpers', () => ({ requireAuthAndRole: vi.fn() }))
vi.mock('@/lib/services/sms.service', () => ({ smsService: { sendSMS: vi.fn() } }))
vi.mock('@/lib/services/email.service', () => ({
  emailService: { sendEmail: vi.fn(), generateEmailHTML: vi.fn() },
}))

import { GET as exportCalendar } from '@/app/api/schedule/export/route'
import { POST as remind } from '@/app/api/recalls/[id]/remind/route'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { prisma } from '@/lib/prisma'
import { remindDueRecalls } from '@/lib/recalls'
import { emailService } from '@/lib/services/email.service'
import { smsService } from '@/lib/services/sms.service'
import { canBook, linkPlanItems, syncVisit } from '@/lib/visit-links'

const params = { params: Promise.resolve({ id: 'r1' }) }
const patient = { id: 'p1', firstName: 'Ann', lastName: 'Lee', phone: '1', email: 'a@example.com' }

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(requireAuthAndRole).mockResolvedValue({ error: null, hospitalId: 'h1' })
  vi.mocked(emailService.generateEmailHTML).mockImplementation(async (s) => s)
})

describe('planned procedures', () => {
  const options = { hospitalId: 'h1', patientId: 'p1' }

  it('refuses ones that are taken or belong to someone else', async () => {
    vi.mocked(prisma.treatmentPlanItem.count).mockResolvedValue(1)
    expect(await canBook(prisma, { ...options, planItemIds: ['a', 'b'] })).toBe(false)
    expect(await canBook(prisma, { ...options, planItemIds: ['a', 'a'] })).toBe(true)
    expect(await canBook(prisma, { ...options, planItemIds: 'a' })).toBe(false)
    const { where } = vi.mocked(prisma.treatmentPlanItem.count).mock.calls[0][0]
    expect(where.treatmentPlan).toMatchObject(options)
  })

  it('refuses a recall of another patient', async () => {
    vi.mocked(prisma.recall.count).mockResolvedValue(0)
    expect(await canBook(prisma, { ...options, planItemIds: [], recallId: 'r1' })).toBe(false)
  })

  it('never takes back work that was done', async () => {
    await linkPlanItems(prisma, 'a1', ['x'])
    await syncVisit(prisma, 'a1', 'CANCELLED')
    const calls = vi.mocked(prisma.treatmentPlanItem.updateMany).mock.calls.map(([c]) => c)
    expect(calls[0].where).toMatchObject({ id: { notIn: ['x'] }, status: { not: 'COMPLETED' } })
    expect(calls[1].data).toEqual({ status: 'SCHEDULED', appointmentId: 'a1' })
    expect(calls[2]).toMatchObject({
      where: { status: { not: 'COMPLETED' } },
      data: { status: 'PENDING', appointmentId: null },
    })
  })

  it('are done, and the recall too, when the visit is', async () => {
    await syncVisit(prisma, 'a1', 'COMPLETED')
    expect(prisma.treatmentPlanItem.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: 'COMPLETED' } })
    )
    expect(prisma.recall.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: 'DONE' } })
    )
  })
})

describe('calendar export', () => {
  const get = (query: string) =>
    exportCalendar(new NextRequest(`http://localhost/api/schedule/export?${query}`))

  it('writes visits in UTC without medical details', async () => {
    vi.mocked(prisma.hospital.findUnique).mockResolvedValue({ name: 'C', timezone: 'Asia/Dhaka' })
    vi.mocked(prisma.chair.findMany).mockResolvedValue([])
    vi.mocked(prisma.appointment.findMany).mockResolvedValue([
      {
        id: 'a1',
        appointmentNo: 'APT1',
        scheduledDate: new Date('2027-01-05'),
        scheduledTime: '10:00',
        duration: 30,
        status: 'CONFIRMED',
        chiefComplaint: 'Secret pain',
        updatedAt: new Date('2027-01-01'),
        patient,
        doctor: { firstName: 'D', lastName: 'R' },
      },
    ])
    const res = await get('from=2027-01-04&to=2027-01-10')
    expect(res.headers.get('Content-Type')).toContain('text/calendar')
    const body = await res.text()
    expect(body).toContain('DTSTART:20270105T040000Z\r\nDTEND:20270105T043000Z')
    expect(body).not.toContain('Secret pain')
    const { where } = vi.mocked(prisma.appointment.findMany).mock.calls[0][0]
    expect(where.hospitalId).toBe('h1')
  })

  it('needs a sensible range', async () => {
    expect((await get('from=2027-01-04')).status).toBe(400)
    expect((await get('from=2020-01-01&to=2027-01-01')).status).toBe(400)
  })
})

describe('recall reminders', () => {
  const recall = { id: 'r1', patient, hospital: { name: 'C' } }
  const send = (body: object) =>
    remind(
      new NextRequest('http://localhost/x', { method: 'POST', body: JSON.stringify(body) }),
      params
    )

  it('escapes the message in an email', async () => {
    vi.mocked(prisma.recall.findFirst).mockResolvedValue(recall)
    expect((await send({ channel: 'EMAIL', message: '<b>Hi' })).status).toBe(200)
    expect(emailService.sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'a@example.com', body: '&lt;b&gt;Hi' })
    )
  })

  it('says why one could not be sent and does not count it as sent', async () => {
    vi.mocked(prisma.recall.findFirst).mockResolvedValue(recall)
    vi.mocked(smsService.sendSMS).mockRejectedValue(new Error('SMS gateway not configured'))
    const res = await send({ channel: 'SMS', message: 'Hi' })
    expect(res.status).toBe(502)
    expect((await res.json()).error).toContain('SMS gateway not configured')
    expect(prisma.recall.update).toHaveBeenCalledTimes(1)
    expect(vi.mocked(prisma.recall.update).mock.calls[0][0].data).not.toHaveProperty(
      'lastRemindedAt'
    )
  })

  describe('by themselves', () => {
    const noon = new Date('2027-01-05T06:00:00Z')
    beforeEach(() => {
      vi.mocked(prisma.setting.findMany).mockResolvedValue([{ hospitalId: 'h1' }])
      vi.mocked(prisma.setting.findFirst).mockResolvedValue({ value: '3' })
      vi.mocked(prisma.hospital.findFirst).mockResolvedValue({
        id: 'h1',
        name: 'C',
        phone: '99',
        locale: 'en-IN',
        country: 'BD',
        timezone: 'Asia/Dhaka',
      })
      vi.mocked(prisma.recall.findMany).mockResolvedValue([recall])
      vi.mocked(prisma.recall.updateMany).mockResolvedValue({ count: 1 })
      vi.mocked(prisma.patientCommunicationPreference.findUnique).mockResolvedValue(null)
    })

    it('go out once, for clinics that turned them on', async () => {
      expect(await remindDueRecalls(noon)).toBe(1)
      const { where } = vi.mocked(prisma.recall.findMany).mock.calls[0][0]
      expect(where).toMatchObject({ status: 'OPEN', lastRemindedAt: null })
      expect(where.dueDate.lte.toISOString()).toContain('2027-01-08')
      vi.mocked(prisma.recall.updateMany).mockResolvedValue({ count: 0 })
      expect(await remindDueRecalls(noon)).toBe(0)
      expect(emailService.sendEmail).toHaveBeenCalledTimes(1)
    })

    it('stay quiet at night and for patients who opted out', async () => {
      expect(await remindDueRecalls(new Date('2027-01-05T20:00:00Z'))).toBe(0)
      vi.mocked(prisma.patientCommunicationPreference.findUnique).mockResolvedValue({
        appointmentReminders: false,
      })
      expect(await remindDueRecalls(noon)).toBe(0)
      expect(emailService.sendEmail).not.toHaveBeenCalled()
      expect(smsService.sendSMS).not.toHaveBeenCalled()
    })
  })
})
