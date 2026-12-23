// @ts-nocheck
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@/lib/prisma', () => import('../__mocks__/prisma'))
vi.mock('@/lib/api-helpers', () => ({ requireAuthAndRole: vi.fn() }))
vi.mock('@/lib/rate-limit', () => ({
  checkRateLimit: vi.fn().mockResolvedValue({ allowed: true, remaining: 1, retryAfterMs: 0 }),
  getClientIp: vi.fn(() => 'test-ip'),
}))

import { POST as book } from '@/app/api/appointments/route'
import { PUT as change } from '@/app/api/appointments/[id]/route'
import { POST as checkIn } from '@/app/api/check-in/[token]/route'
import { DELETE as deleteChair } from '@/app/api/schedule/chairs/[id]/route'
import { GET as listExceptions, POST as addException } from '@/app/api/schedule/exceptions/route'
import { PUT as saveHours } from '@/app/api/schedule/hours/route'
import { GET as nextSlot } from '@/app/api/schedule/next-slot/route'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { createCheckInToken, readCheckInToken } from '@/lib/check-in-token'
import { prisma } from '@/lib/prisma'
import { checkRateLimit } from '@/lib/rate-limit'
import { addDays, clinicNow, toUTCDate } from '@/lib/schedule'

const req = (path: string, method = 'GET', body?: unknown) =>
  new NextRequest(`http://localhost${path}`, { method, body: body && JSON.stringify(body) })
const signIn = (role: string, staffId?: string) =>
  vi.mocked(requireAuthAndRole).mockResolvedValue({
    error: null,
    hospitalId: 'h1',
    user: { id: 'u1', role, staffId },
  })
const params = (value: object) => ({ params: Promise.resolve(value) })
const shift = { dayOfWeek: 1, startTime: '09:00', endTime: '13:00' }

// jsdom has a Uint8Array of its own, which jose does not take a key in.
vi.stubGlobal('Uint8Array', new TextEncoder().encode('').constructor)

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(checkRateLimit).mockResolvedValue({ allowed: true })
  vi.mocked(prisma.$transaction).mockImplementation((fn) => fn(prisma))
  for (const model of ['clinicShift', 'scheduleException', 'staffShift', 'holiday', 'leave']) {
    vi.mocked(prisma[model].findMany).mockResolvedValue([])
  }
  vi.mocked(prisma.appointment.findMany).mockResolvedValue([])
  vi.mocked(prisma.staff.findFirst).mockResolvedValue({ id: 'd1' })
  process.env.NEXTAUTH_SECRET = 'test-secret-for-check-in'
  signIn('ADMIN')
})

describe('booking over another appointment', () => {
  const day = addDays(new Date().toISOString().slice(0, 10), 10)
  const body = {
    patientId: 'p1',
    doctorId: 'd1',
    scheduledDate: day,
    scheduledTime: '10:00',
    duration: 60,
    chairNumber: 2,
  }
  const booked = (doctorId: string) =>
    vi
      .mocked(prisma.appointment.findMany)
      .mockResolvedValue([{ appointmentNo: 'A1', scheduledTime: '10:30', duration: 30, doctorId }])

  it.each([
    ['doctor', 'd1'],
    ['chair', 'd2'],
  ])('is refused when it overlaps for the %s, unless allowed', async (kind, doctorId) => {
    vi.mocked(prisma.patient.findFirst).mockResolvedValue({ id: 'p1' })
    vi.mocked(prisma.appointment.create).mockResolvedValue({ id: 'a2' })
    booked(doctorId)
    const res = await book(req('/api/appointments', 'POST', body))
    expect(res.status).toBe(409)
    expect(await res.json()).toMatchObject({ code: 'OVERLAP', conflicts: [{ with: kind }] })
    expect(prisma.appointment.create).not.toHaveBeenCalled()

    const again = await book(req('/api/appointments', 'POST', { ...body, allowOverlap: true }))
    expect(again.status).toBe(201)
  })

  it('checks a move, but not an edit that keeps the time', async () => {
    vi.mocked(prisma.appointment.findFirst).mockImplementation(async ({ where }) =>
      where.id === 'a1' ? { id: 'a1', ...body, scheduledDate: toUTCDate(day) } : null
    )
    vi.mocked(prisma.appointment.update).mockResolvedValue({ id: 'a1' })
    booked('d1')
    const put = (data: object) => change(req('/x', 'PUT', data), params({ id: 'a1' }))
    expect((await put({ scheduledTime: '10:15' })).status).toBe(409)
    expect((await put({ duration: 90 })).status).toBe(409)
    expect((await put({ notes: 'Bring X-ray' })).status).toBe(200)
  })
})

describe('hours', () => {
  const put = (body: object) => saveHours(req('/api/schedule/hours', 'PUT', body))

  it('lets a doctor change only their own', async () => {
    signIn('DOCTOR', 'd1')
    expect((await put({ shifts: [shift] })).status).toBe(403)
    expect((await put({ staffId: 'd2', shifts: [shift] })).status).toBe(403)
    expect((await put({ staffId: 'd1', shifts: [shift] })).status).toBe(200)
    expect(prisma.staffShift.createMany).toHaveBeenCalledTimes(1)
  })

  it('refuses overlapping shifts and a clinic without any', async () => {
    const overlapping = { ...shift, startTime: '12:00', endTime: '15:00' }
    expect((await put({ shifts: [shift, overlapping] })).status).toBe(400)
    expect((await put({ shifts: [] })).status).toBe(400)
    expect(prisma.clinicShift.deleteMany).not.toHaveBeenCalled()
  })
})

describe('special dates', () => {
  it('says how many bookings a closure affects', async () => {
    vi.mocked(prisma.scheduleException.create).mockResolvedValue({ id: 'e1' })
    vi.mocked(prisma.appointment.count).mockResolvedValue(3)
    const body = { startDate: '2030-01-01', endDate: '2030-01-02', kind: 'CLOSED' }
    const res = await addException(req('/x', 'POST', body))
    expect(res.status).toBe(201)
    expect(await res.json()).toEqual({ id: 'e1', affected: 3 })
  })

  it('keeps the reason for time off from other staff', async () => {
    const row = {
      id: 'e1',
      staffId: 'd1',
      startDate: new Date('2030-01-01'),
      endDate: new Date('2030-01-01'),
      kind: 'CLOSED',
      hours: null,
      reason: 'Surgery',
    }
    vi.mocked(prisma.scheduleException.findMany).mockResolvedValue([row])
    const reason = async () =>
      (await (await listExceptions(req('/x?staffId=d1'))).json()).exceptions[0].reason
    expect(await reason()).toBe('Surgery')
    signIn('RECEPTIONIST')
    expect(await reason()).toBeNull()
  })
})

describe('next free slot', () => {
  it('skips what is booked and closed days', async () => {
    const tomorrow = addDays(clinicNow('UTC').date, 1)
    vi.mocked(prisma.hospital.findUnique).mockResolvedValue({ timezone: 'UTC' })
    vi.mocked(prisma.clinicShift.findMany).mockResolvedValue(
      [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({ ...shift, dayOfWeek }))
    )
    vi.mocked(prisma.holiday.findMany).mockResolvedValue([
      { name: 'Eid', date: toUTCDate(tomorrow), isRecurring: false },
    ])
    vi.mocked(prisma.staff.findMany).mockResolvedValue([{ id: 'd1' }])
    vi.mocked(prisma.appointment.findMany).mockResolvedValue([
      {
        doctorId: 'd1',
        scheduledDate: toUTCDate(addDays(tomorrow, 1)),
        scheduledTime: '09:00',
        duration: 50,
      },
    ])
    const res = await nextSlot(req(`/api/schedule/next-slot?duration=30&from=${tomorrow}`))
    expect(await res.json()).toEqual({
      slot: { date: addDays(tomorrow, 1), time: '10:00', doctorId: 'd1' },
    })
  })
})

describe('chairs', () => {
  it('keeps a chair that appointments name', async () => {
    vi.mocked(prisma.chair.findFirst).mockResolvedValue({ id: 'c1', number: 1 })
    vi.mocked(prisma.appointment.count).mockResolvedValue(2)
    vi.mocked(prisma.chair.count).mockResolvedValue(5)
    const res = await deleteChair(req('/x', 'DELETE'), params({ id: 'c1' }))
    expect(res.status).toBe(409)
    expect(prisma.chair.delete).not.toHaveBeenCalled()
  })
})

describe('checking in by code', () => {
  const visit = (date: string, status = 'CONFIRMED') =>
    vi.mocked(prisma.appointment.findFirst).mockResolvedValue({
      id: 'a1',
      status,
      scheduledDate: toUTCDate(date),
      scheduledTime: '00:00',
      hospital: { name: 'Demo', timezone: 'UTC' },
    })
  const post = async (token: string) => checkIn(req('/x', 'POST'), params({ token }))

  it('checks in today’s visit, for the clinic in the token', async () => {
    visit(clinicNow('UTC').date)
    vi.mocked(prisma.appointment.update).mockResolvedValue({ status: 'CHECKED_IN' })
    const res = await post(await createCheckInToken('a1', 'h1'))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ clinic: 'Demo', time: '00:00', status: 'CHECKED_IN' })
    expect(vi.mocked(prisma.appointment.findFirst).mock.calls[0][0].where).toEqual({
      id: 'a1',
      hospitalId: 'h1',
    })
  })

  it('refuses another day’s visit, a cancelled one and a made-up code', async () => {
    const token = await createCheckInToken('a1', 'h1')
    visit(addDays(clinicNow('UTC').date, 1))
    expect((await post(token)).status).toBe(409)
    visit(clinicNow('UTC').date, 'CANCELLED')
    expect((await post(token)).status).toBe(409)
    expect((await post('nonsense')).status).toBe(410)
    expect(prisma.appointment.update).not.toHaveBeenCalled()
  })

  it('does not take a sign-in token, or serve as one', async () => {
    const { SignJWT, jwtVerify } = await import('jose')
    const secret = new TextEncoder().encode(process.env.NEXTAUTH_SECRET)
    const other = await new SignJWT({ appointmentId: 'a1', hospitalId: 'h1' })
      .setProtectedHeader({ alg: 'HS256' })
      .sign(secret)
    expect(await readCheckInToken(other)).toBeNull()
    await expect(jwtVerify(await createCheckInToken('a1', 'h1'), secret)).rejects.toThrow()
  })
})
