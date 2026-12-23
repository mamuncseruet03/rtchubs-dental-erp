// @ts-nocheck
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

vi.mock('@/lib/prisma', () => import('../__mocks__/prisma'))
vi.mock('@/lib/api-helpers', () => ({ requireAuthAndRole: vi.fn() }))

import { POST as open } from '@/app/api/public/quotation/[token]/route'
import { POST as invoice } from '@/app/api/quotations/[id]/invoice/route'
import { DELETE as remove, PATCH as act, PUT as edit } from '@/app/api/quotations/[id]/route'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { prisma } from '@/lib/prisma'
import { _resetRateLimits } from '@/lib/rate-limit'

const params = { params: Promise.resolve({ id: 'q1', token: 'tok' }) }
const request = (body = {}) =>
  new NextRequest('http://localhost/api/x', { method: 'POST', body: JSON.stringify(body) })
const quotation = (more = {}) => ({
  id: 'q1',
  hospitalId: 'h1',
  patientId: 'p1',
  quotationNo: 'QUO-202612-0001',
  version: 1,
  status: 'SENT',
  validFrom: new Date('2026-01-01T00:00:00Z'),
  validUntil: null,
  subtotal: 75,
  discountAmount: 1,
  taxAmount: 0,
  taxComponents: [],
  totalAmount: 74,
  internalNotes: 'secret note',
  publicToken: 'tok',
  items: [
    {
      id: 'i1',
      planItemId: 'pi1',
      description: 'Crown',
      toothNumbers: '36',
      quantity: 1,
      unitPrice: 75,
      amount: 74,
      taxable: false,
    },
  ],
  invoices: [],
  hospital: { name: 'Clinic' },
  patient: { firstName: 'D', lastName: 'G', phone: '555-0007' },
  ...more,
})
const found = (more) => {
  vi.mocked(prisma.quotation.findFirst).mockResolvedValue(quotation(more))
  vi.mocked(prisma.quotation.findUnique).mockResolvedValue(quotation(more))
}

beforeEach(() => {
  vi.resetAllMocks()
  _resetRateLimits()
  vi.mocked(requireAuthAndRole).mockResolvedValue({
    error: null,
    hospitalId: 'h1',
    user: { id: 'u1', role: 'ADMIN' },
  })
  vi.mocked(prisma.$transaction).mockImplementation((work) => work(prisma))
  vi.mocked(prisma.hospital.findUnique).mockResolvedValue({ timezone: 'Asia/Dhaka', country: 'BD' })
  vi.mocked(prisma.treatmentPlanItem.findMany).mockResolvedValue([{ id: 'pi1', treatmentId: 't1' }])
  vi.mocked(prisma.invoice.create).mockResolvedValue({ id: 'inv1' })
  found()
})

describe('answering at the clinic', () => {
  it('stores who agreed', async () => {
    const res = await act(
      request({ action: 'accept', signedBy: 'Daniel', signedRelation: 'PATIENT' }),
      params
    )
    expect(res.status).toBe(200)
    expect(prisma.quotation.update.mock.calls[0][0].data).toMatchObject({
      status: 'ACCEPTED',
      signedBy: 'Daniel',
      answeredVia: 'STAFF',
    })
  })

  it('refuses a second answer, an expired one, and one without a name', async () => {
    found({ status: 'REJECTED' })
    const yes = { action: 'accept', signedBy: 'Daniel', signedRelation: 'PATIENT' }
    expect((await act(request(yes), params)).status).toBe(400)
    found({ validUntil: new Date('2026-01-02T00:00:00Z') })
    expect((await act(request(yes), params)).status).toBe(400)
    found()
    expect((await act(request({ action: 'accept' }), params)).status).toBe(400)
    expect(prisma.quotation.update).not.toHaveBeenCalled()
  })

  it('only deletes a draft', async () => {
    expect((await remove(request(), params)).status).toBe(400)
    expect(prisma.quotation.delete).not.toHaveBeenCalled()
  })

  it('only changes a draft', async () => {
    vi.mocked(prisma.patient.findFirst).mockResolvedValue({ id: 'p1' })
    vi.mocked(prisma.procedure.count).mockResolvedValue(0)
    const body = {
      patientId: 'p1',
      validFrom: '2026-12-23',
      items: [{ description: 'Crown', quantity: 1, unitPrice: 5 }],
    }
    expect((await edit(request(body), params)).status).toBe(400)
    expect(prisma.quotation.update).not.toHaveBeenCalled()
  })
})

describe('invoicing', () => {
  it('copies the amounts of an accepted quotation', async () => {
    found({ status: 'ACCEPTED' })
    expect((await invoice(request(), params)).status).toBe(201)
    const { data } = prisma.invoice.create.mock.calls[0][0]
    expect(data).toMatchObject({
      quotationId: 'q1',
      subtotal: 75,
      discountAmount: 1,
      totalAmount: 74,
      balanceAmount: 74,
    })
    expect(data.items.create[0]).toMatchObject({ treatmentId: 't1', description: 'Crown (36)' })
  })

  it('makes only one, and none before the patient agreed', async () => {
    expect((await invoice(request(), params)).status).toBe(400)
    found({ status: 'ACCEPTED', invoices: [{ id: 'inv0' }] })
    const res = await invoice(request(), params)
    expect([res.status, await res.json()]).toEqual([200, { id: 'inv0' }])
    expect(prisma.invoice.create).not.toHaveBeenCalled()
  })
})

describe('the shared link', () => {
  it('opens for the right digits, without the internal notes', async () => {
    expect((await open(request({ phone: '1234' }), params)).status).toBe(403)
    const res = await open(request({ phone: '0007' }), params)
    expect(res.status).toBe(200)
    expect(JSON.stringify(await res.json())).not.toContain('secret note')
  })

  it('stops guessing, even once the guess is right', async () => {
    for (let i = 0; i < 10; i++) await open(request({ phone: '1234' }), params)
    expect((await open(request({ phone: '0007' }), params)).status).toBe(429)
  })

  it('takes one answer, and is gone once cancelled', async () => {
    const answer = { action: 'accept', signedBy: 'Daniel', signedRelation: 'PATIENT' }
    vi.mocked(prisma.quotation.updateMany).mockResolvedValue({ count: 0 })
    expect((await open(request({ phone: '0007', answer }), params)).status).toBe(409)
    found({ status: 'CANCELLED' })
    expect((await open(request({ phone: '0007' }), params)).status).toBe(404)
  })
})
