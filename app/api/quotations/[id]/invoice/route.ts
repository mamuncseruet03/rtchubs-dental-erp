import { NextRequest, NextResponse } from 'next/server'
import { forBilling } from '@/lib/quotation-api'
import { invoiceQuotation } from '@/lib/services/quotation.service'

/** POST: the invoice of an accepted quotation, made if there is none yet. */
export const POST = (_request: NextRequest, { params }: { params: Promise<{ id: string }> }) =>
  forBilling('Failed to create the invoice', async ({ hospitalId, userId }) => {
    const { id, created } = await invoiceQuotation((await params).id, hospitalId, userId)
    return NextResponse.json({ id }, { status: created ? 201 : 200 })
  })
