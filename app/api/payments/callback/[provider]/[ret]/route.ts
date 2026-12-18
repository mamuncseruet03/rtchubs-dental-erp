import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getGateway, type GatewayProvider } from '@/lib/payment-gateways'
import { settlePayment } from '@/lib/payment-gateways/settle'
import { appBaseUrl, parseReturnSegment } from '@/lib/payment-gateways/callback-url'
import { logger } from '@/lib/logger'

/**
 * Return and notification endpoint for the redirect-based Bangladeshi gateways.
 *
 *   bKash:      GET  /api/payments/callback/bkash/<ret>?paymentID=…&status=success|failure|cancel
 *   SSLCommerz: POST /api/payments/callback/sslcommerz/<ret>   (success / fail / cancel)
 *               POST /api/payments/callback/sslcommerz/ipn     (server-to-server IPN)
 *
 * `<ret>` is `dashboard` or `link-<payment link token>` and decides where the
 * payer is sent afterwards. Nothing posted here is trusted: the payment is
 * confirmed with the gateway (bKash execute/query, SSLCommerz Order
 * Validation API) before the invoice is settled.
 *
 * These URLs must be reachable from the internet — a gateway cannot call
 * localhost — so NEXTAUTH_URL must be the clinic's public https address.
 */

type Outcome = 'success' | 'failed' | 'cancelled'

const PROVIDERS: Record<string, GatewayProvider> = { bkash: 'BKASH', sslcommerz: 'SSLCOMMERZ' }

async function confirmAndSettle(
  provider: GatewayProvider,
  gatewayOrderId: string,
  gatewayPaymentId: string
): Promise<{ outcome: Outcome; invoiceId?: string }> {
  // The PENDING row reserved when the order was created maps the gateway's id
  // back to a clinic and invoice.
  const reserved = await prisma.payment.findFirst({
    where: { gatewayOrderId },
    select: { hospitalId: true, invoiceId: true, amount: true, status: true },
  })
  if (!reserved) {
    logger.error({ gatewayOrderId, provider }, 'Payment callback: no reserved payment')
    return { outcome: 'failed' }
  }
  if (reserved.status === 'COMPLETED') return { outcome: 'success', invoiceId: reserved.invoiceId }

  const gatewayResult = await getGateway(reserved.hospitalId, provider)
  if (!gatewayResult) return { outcome: 'failed', invoiceId: reserved.invoiceId }

  const result = await gatewayResult.gateway.verifyPayment({
    orderId: gatewayOrderId,
    paymentId: gatewayPaymentId,
    signature: '',
  })
  if (!result.verified) {
    logger.info({ gatewayOrderId, provider, status: result.status }, 'Payment not confirmed')
    return { outcome: 'failed', invoiceId: reserved.invoiceId }
  }

  // Settle for what the gateway confirmed was paid, never more than reserved.
  const reservedAmount = Number(reserved.amount)
  const amount =
    result.amount !== undefined ? Math.min(result.amount, reservedAmount) : reservedAmount

  await settlePayment({
    hospitalId: reserved.hospitalId,
    invoiceId: reserved.invoiceId,
    gatewayOrderId,
    provider: provider.toLowerCase(),
    amount,
    gatewayPaymentId,
    transactionId: result.transactionId,
    gatewayStatus: result.status,
    notes: `Online payment via ${provider === 'BKASH' ? 'bKash' : 'SSLCommerz'}`,
  })
  return { outcome: 'success', invoiceId: reserved.invoiceId }
}

async function redirectAfter(
  linkToken: string | undefined,
  invoiceId: string | undefined,
  outcome: Outcome
): Promise<NextResponse> {
  const base = appBaseUrl()
  let target = `${base}/billing/invoices${invoiceId ? `/${invoiceId}` : ''}?payment=${outcome}`

  if (linkToken) {
    if (outcome === 'success') {
      await prisma.paymentLink
        .updateMany({ where: { token: linkToken, usedAt: null }, data: { usedAt: new Date() } })
        .catch((err) => logger.error({ err }, 'Payment callback: could not mark link used'))
    }
    target = `${base}/pay/${linkToken}?payment=${outcome}`
  }
  // 303 so a POST callback (SSLCommerz) turns into a GET of the page.
  return NextResponse.redirect(target, 303)
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ provider: string; ret: string }> }
) {
  const { provider, ret } = await params
  if (PROVIDERS[provider] !== 'BKASH') {
    return NextResponse.json({ error: 'Unsupported callback' }, { status: 404 })
  }
  const { linkToken } = parseReturnSegment(ret)
  const paymentId = req.nextUrl.searchParams.get('paymentID') || ''
  const status = req.nextUrl.searchParams.get('status')

  if (!paymentId) return redirectAfter(linkToken, undefined, 'failed')
  if (status !== 'success') {
    const reserved = await prisma.payment.findFirst({
      where: { gatewayOrderId: paymentId },
      select: { invoiceId: true },
    })
    return redirectAfter(
      linkToken,
      reserved?.invoiceId,
      status === 'cancel' ? 'cancelled' : 'failed'
    )
  }

  try {
    const { outcome, invoiceId } = await confirmAndSettle('BKASH', paymentId, paymentId)
    return redirectAfter(linkToken, invoiceId, outcome)
  } catch (err) {
    logger.error({ err, paymentId }, 'bKash callback error')
    return redirectAfter(linkToken, undefined, 'failed')
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ provider: string; ret: string }> }
) {
  const { provider, ret } = await params
  if (PROVIDERS[provider] !== 'SSLCOMMERZ') {
    return NextResponse.json({ error: 'Unsupported callback' }, { status: 404 })
  }
  const { linkToken, isIpn } = parseReturnSegment(ret)

  const form = new URLSearchParams(await req.text())
  const tranId = form.get('tran_id') || ''
  const valId = form.get('val_id') || ''
  const status = (form.get('status') || '').toUpperCase()

  let outcome: Outcome = status === 'CANCELLED' ? 'cancelled' : 'failed'
  let invoiceId: string | undefined

  try {
    if (tranId && valId && (status === 'VALID' || status === 'VALIDATED')) {
      ;({ outcome, invoiceId } = await confirmAndSettle('SSLCOMMERZ', tranId, valId))
    } else if (tranId) {
      const reserved = await prisma.payment.findFirst({
        where: { gatewayOrderId: tranId },
        select: { invoiceId: true },
      })
      invoiceId = reserved?.invoiceId
    }
  } catch (err) {
    logger.error({ err, tranId }, 'SSLCommerz callback error')
    outcome = 'failed'
  }

  // The IPN is a server call: acknowledge it, never redirect.
  if (isIpn) return NextResponse.json({ status: outcome === 'success' ? 'ok' : 'ignored' })
  return redirectAfter(linkToken, invoiceId, outcome)
}
