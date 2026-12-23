import { NextResponse } from 'next/server'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { translateError } from '@/lib/i18n/api-messages'
import { logger } from '@/lib/logger'
import { BILLING_ROLES } from '@/lib/quotation'
import { QuotationError } from '@/lib/services/quotation.service'

/** Runs a quotation request for the billing roles and answers its refusals. */
export async function forBilling(
  failure: string,
  work: (who: { hospitalId: string; userId: string; role: string }) => Promise<Response>
): Promise<Response> {
  const { error, hospitalId, user } = await requireAuthAndRole(BILLING_ROLES)
  if (error || !hospitalId || !user) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }
  try {
    return await work({ hospitalId, userId: user.id, role: user.role })
  } catch (err) {
    if (err instanceof QuotationError) {
      return NextResponse.json({ error: await translateError(err.message) }, { status: err.status })
    }
    logger.error({ err }, failure)
    return NextResponse.json({ error: await translateError(failure) }, { status: 500 })
  }
}
