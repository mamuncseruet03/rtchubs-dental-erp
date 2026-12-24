import { NextRequest, NextResponse } from 'next/server'
import { generateQuotationNo } from '@/lib/clinical-numbers'
import type { Prisma } from '@/lib/generated/prisma/client'
import { prisma } from '@/lib/prisma'
import { isExpired, QUOTATION_STATUSES, quotationSchema } from '@/lib/quotation'
import { forBilling } from '@/lib/quotation-api'
import { clinicToday, quotationData, QuotationError } from '@/lib/services/quotation.service'

const PAGE = 20

/** GET /api/quotations?search&status&patientId&page: newest first. */
export const GET = (request: NextRequest) =>
  forBilling('Failed to load the quotations', async ({ hospitalId }) => {
    const query = request.nextUrl.searchParams
    const search = query.get('search')?.trim()
    const status = QUOTATION_STATUSES.find((s) => s === query.get('status'))
    const patientId = query.get('patientId')
    const page = Math.max(1, Number.parseInt(query.get('page') ?? '') || 1)
    const where: Prisma.QuotationWhereInput = {
      hospitalId,
      ...(status && { status }),
      ...(patientId && { patientId }),
      ...(search && {
        OR: [
          { quotationNo: { contains: search } },
          { patient: { firstName: { contains: search } } },
          { patient: { lastName: { contains: search } } },
          { patient: { patientId: { contains: search } } },
        ],
      }),
    }
    const [rows, total, today] = await Promise.all([
      prisma.quotation.findMany({
        where,
        select: {
          id: true,
          quotationNo: true,
          version: true,
          status: true,
          validUntil: true,
          totalAmount: true,
          createdAt: true,
          patient: { select: { id: true, patientId: true, firstName: true, lastName: true } },
          invoices: {
            where: { status: { not: 'CANCELLED' } },
            select: { paidAmount: true, totalAmount: true },
          },
        },
        orderBy: [{ createdAt: 'desc' }, { version: 'desc' }],
        skip: (page - 1) * PAGE,
        take: PAGE,
      }),
      prisma.quotation.count({ where }),
      clinicToday(hospitalId),
    ])
    return NextResponse.json({
      quotations: rows.map(({ invoices, ...q }) => ({
        ...q,
        expired: isExpired(q, today),
        invoiced: invoices.length > 0,
        paid: invoices.reduce((sum, i) => sum + Number(i.paidAmount), 0),
      })),
      total,
      pages: Math.max(1, Math.ceil(total / PAGE)),
    })
  })

/** POST /api/quotations: a new draft. */
export const POST = (request: NextRequest) =>
  forBilling('Failed to save the quotation', async ({ hospitalId, userId }) => {
    const parsed = quotationSchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) throw new QuotationError('Check the quotation: something is missing')
    const { data, items } = await quotationData(hospitalId, parsed.data)
    const quotation = await prisma.quotation.create({
      data: {
        ...data,
        hospitalId,
        createdById: userId,
        quotationNo: await generateQuotationNo(prisma, hospitalId),
        items: { create: items },
      },
      select: { id: true },
    })
    return NextResponse.json(quotation, { status: 201 })
  })
