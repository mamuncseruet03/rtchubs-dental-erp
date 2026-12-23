// @ts-nocheck
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@/lib/prisma', () => import('../__mocks__/prisma'))
vi.mock('@/lib/api-helpers', () => ({ requireAuthAndRole: vi.fn() }))

import { PUT as saveHistory } from '@/app/api/patients/[id]/medical-history/route'
import { DELETE as deleteNote } from '@/app/api/patients/[id]/notes/[noteId]/route'
import { POST as addNote } from '@/app/api/patients/[id]/notes/route'
import { POST as perform } from '@/app/api/patients/[id]/performed/route'
import { DELETE as unplan, POST as plan } from '@/app/api/patients/[id]/plan-items/route'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { prisma } from '@/lib/prisma'

const params = { params: Promise.resolve({ id: 'p1', noteId: 'n1' }) }
const request = (body, query = '') =>
  new NextRequest(`http://localhost/api/patients/p1/x${query}`, {
    method: 'POST',
    body: JSON.stringify(body),
  })
const as = (role) =>
  vi.mocked(requireAuthAndRole).mockResolvedValue({
    error: null,
    hospitalId: 'h1',
    user: { id: 'u1', role },
  })

beforeEach(() => {
  vi.resetAllMocks()
  as('DOCTOR')
  vi.mocked(prisma.$transaction).mockImplementation(async (work) =>
    typeof work === 'function' ? work(prisma) : Promise.all(work)
  )
  vi.mocked(prisma.patient.findFirst).mockResolvedValue({ id: 'p1' })
  vi.mocked(prisma.staff.findFirst).mockResolvedValue({ id: 'd1' })
  vi.mocked(prisma.procedure.findFirst).mockResolvedValue({
    id: 'pr1',
    name: 'Filling',
    basePrice: 500,
    defaultDuration: 30,
  })
})

describe('recording performed work', () => {
  it('makes one completed treatment per tooth at the catalogue price', async () => {
    const res = await perform(
      request({ procedureId: 'pr1', doctorId: 'd1', teeth: [11, 12, 11] }),
      params
    )
    expect(res.status).toBe(201)
    const made = vi.mocked(prisma.treatment.create).mock.calls.map(([c]) => c.data)
    expect(made.map((d) => d.toothNumbers)).toEqual(['11', '12'])
    expect(made[0]).toMatchObject({ status: 'COMPLETED', cost: 500, hospitalId: 'h1' })
  })

  it('makes one for the whole mouth, and refuses a tooth that does not exist', async () => {
    await perform(request({ procedureId: 'pr1', doctorId: 'd1', teeth: [] }), params)
    expect(vi.mocked(prisma.treatment.create).mock.calls[0][0].data.toothNumbers).toBeNull()
    const res = await perform(request({ procedureId: 'pr1', doctorId: 'd1', teeth: [19] }), params)
    expect(res.status).toBe(400)
  })

  it('records a planned procedure once, and only in a plan under way', async () => {
    const item = { id: 'i1', treatmentPlan: { status: 'IN_PROGRESS' } }
    const body = { planItemId: 'i1', doctorId: 'd1' }
    vi.mocked(prisma.treatmentPlanItem.findFirst).mockResolvedValue(item)
    vi.mocked(prisma.treatmentPlanItem.updateMany).mockResolvedValue({ count: 0 })
    expect((await perform(request(body), params)).status).toBe(409)
    vi.mocked(prisma.treatmentPlanItem.findFirst).mockResolvedValue({
      ...item,
      treatmentPlan: { status: 'ACCEPTED' },
    })
    expect((await perform(request(body), params)).status).toBe(409)
    expect(prisma.treatment.create).not.toHaveBeenCalled()
  })
})

describe('planning from the chart', () => {
  it('starts a plan, or adds after what a plan has', async () => {
    vi.mocked(prisma.treatmentPlan.create).mockResolvedValue({ id: 'new' })
    await plan(request({ procedureId: 'pr1', teeth: [11, 12] }), params)
    const { data } = vi.mocked(prisma.treatmentPlan.create).mock.calls[0][0]
    expect(data).toMatchObject({ estimatedCost: 1000, estimatedDuration: 60, title: 'Filling' })

    vi.mocked(prisma.treatmentPlan.findFirst).mockResolvedValue({
      id: 'pl1',
      items: [{ priority: 4 }],
    })
    vi.mocked(prisma.treatmentPlan.update).mockResolvedValue({ id: 'pl1' })
    await plan(request({ planId: 'pl1', procedureId: 'pr1', teeth: [11] }), params)
    const update = vi.mocked(prisma.treatmentPlan.update).mock.calls[0][0]
    expect(update.data.items.create[0].priority).toBe(5)
  })

  it('leaves a plan alone once the patient has agreed to it', async () => {
    vi.mocked(prisma.treatmentPlan.findFirst).mockResolvedValue(null)
    const res = await plan(request({ planId: 'pl1', procedureId: 'pr1', teeth: [] }), params)
    expect(res.status).toBe(409)
    expect(vi.mocked(prisma.treatmentPlan.findFirst).mock.calls[0][0].where).toMatchObject({
      hospitalId: 'h1',
      patientId: 'p1',
      consentGiven: false,
    })
    vi.mocked(prisma.treatmentPlanItem.findFirst).mockResolvedValue(null)
    expect((await unplan(request({}, '?itemId=i1'), params)).status).toBe(409)
  })
})

describe('notes', () => {
  it('lets the front desk write administrative ones only', async () => {
    as('RECEPTIONIST')
    vi.mocked(prisma.patientNote.create).mockResolvedValue({ id: 'n1' })
    expect((await addNote(request({ type: 'DIAGNOSIS', body: 'x' }), params)).status).toBe(403)
    expect((await addNote(request({ type: 'ADMINISTRATIVE', body: 'x' }), params)).status).toBe(201)
  })

  it('hides a deleted note, and lets only its author or an admin do so', async () => {
    vi.mocked(prisma.patientNote.updateMany).mockResolvedValue({ count: 0 })
    expect((await deleteNote(request({}), params)).status).toBe(404)
    as('ADMIN')
    vi.mocked(prisma.patientNote.updateMany).mockResolvedValue({ count: 1 })
    expect((await deleteNote(request({}), params)).status).toBe(200)
    const [[byAuthor], [byAdmin]] = vi.mocked(prisma.patientNote.updateMany).mock.calls
    expect(byAuthor.where).toMatchObject({ authorId: 'u1', hospitalId: 'h1' })
    expect(byAdmin.where).not.toHaveProperty('authorId')
    expect(byAdmin.data.deletedAt).toBeInstanceOf(Date)
  })
})

describe('medical history', () => {
  it('is saved for a patient that had none, and drops the AI summary made without it', async () => {
    const res = await saveHistory(request({ hasDiabetes: true, diabetesType: 'Type 2' }), params)
    expect(res.status).toBe(200)
    expect(prisma.medicalHistory.upsert).toHaveBeenCalledWith({
      where: { patientId: 'p1' },
      update: { hasDiabetes: true, diabetesType: 'Type 2' },
      create: { patientId: 'p1', hasDiabetes: true, diabetesType: 'Type 2' },
    })
    expect(vi.mocked(prisma.patient.update).mock.calls[0][0].data.aiSummaryAt).toBeNull()
  })

  it('refuses text that does not fit, and patients of another clinic', async () => {
    const res = await saveHistory(request({ diabetesType: 'x'.repeat(200) }), params)
    expect(res.status).toBe(400)
    vi.mocked(prisma.patient.findFirst).mockResolvedValue(null)
    expect((await saveHistory(request({ hasAsthma: true }), params)).status).toBe(404)
    expect(prisma.medicalHistory.upsert).not.toHaveBeenCalled()
  })
})
