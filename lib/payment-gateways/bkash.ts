import type {
  PaymentGateway,
  CreateOrderParams,
  VerifyPaymentParams,
  VerifyPaymentResult,
  GatewayOrder,
  GatewayCredentials,
  CheckoutConfig,
  RefundParams,
  RefundResult,
} from './types'
import { gatewayCallbackUrl } from './callback-url'

/**
 * bKash Tokenized Checkout (URL-based, no agreement).
 *
 * Flow: grant token → create payment (returns bkashURL) → payer approves on
 * bKash → bKash redirects to callbackURL?paymentID=…&status=success|failure|cancel
 * → execute payment (server) → query payment as the fallback.
 *
 * Paths and fields follow developer.bka.sh (v2 tokenized-checkout), checked
 * 2026-12-14. The sandbox base URL is from those docs; the live base URL was
 * not published on the pages read — confirm it with bKash during onboarding.
 */
export const BKASH_SANDBOX_BASE_URL = 'https://tokenized.sandbox.bka.sh/v2/tokenized-checkout'
export const BKASH_LIVE_BASE_URL = 'https://tokenized.pay.bka.sh/v2/tokenized-checkout'

// bKash allows only ~2 grant-token calls per hour per app, and a token lives
// 3600 s. Cache it per app key + mode and refresh a few minutes early.
const TOKEN_REUSE_MS = 50 * 60 * 1000
const tokenCache = new Map<string, { token: string; expiresAt: number }>()

/** Test hook: forget cached tokens. */
export function clearBkashTokenCache() {
  tokenCache.clear()
}

type BkashResponse = Record<string, unknown>

function str(value: unknown): string | undefined {
  return typeof value === 'string' && value ? value : undefined
}

function bkashError(data: BkashResponse, fallback: string): Error {
  return new Error(
    str(data.errorMessageEn) || str(data.statusMessage) || str(data.errorMessage) || fallback
  )
}

export class BkashGateway implements PaymentGateway {
  private appKey: string
  private appSecret: string
  private username: string
  private password: string
  private baseUrl: string

  constructor(credentials: GatewayCredentials) {
    if (
      !credentials.bkashAppKey ||
      !credentials.bkashAppSecret ||
      !credentials.bkashUsername ||
      !credentials.bkashPassword
    ) {
      throw new Error('bKash credentials (app key, app secret, username, password) are required')
    }
    this.appKey = credentials.bkashAppKey
    this.appSecret = credentials.bkashAppSecret
    this.username = credentials.bkashUsername
    this.password = credentials.bkashPassword
    this.baseUrl = credentials.isLiveMode ? BKASH_LIVE_BASE_URL : BKASH_SANDBOX_BASE_URL
  }

  private async post(path: string, body: unknown, headers: Record<string, string>) {
    const res = await fetch(`${this.baseUrl}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...headers },
      body: JSON.stringify(body),
    })
    let data: BkashResponse = {}
    try {
      data = (await res.json()) as BkashResponse
    } catch {
      // fall through to the status check
    }
    if (!res.ok) throw bkashError(data, `bKash API error: ${res.status}`)
    return data
  }

  /** id_token from Grant Token, cached to respect bKash's rate limit. */
  async getToken(): Promise<string> {
    const cacheKey = `${this.baseUrl}|${this.appKey}`
    const cached = tokenCache.get(cacheKey)
    if (cached && cached.expiresAt > Date.now()) return cached.token

    const data = await this.post(
      '/auth/grant-token',
      { app_key: this.appKey, app_secret: this.appSecret },
      { username: this.username, password: this.password }
    )
    const token = str(data.id_token)
    if (!token || (data.statusCode !== undefined && data.statusCode !== '0000')) {
      throw bkashError(data, 'bKash grant token failed')
    }
    tokenCache.set(cacheKey, { token, expiresAt: Date.now() + TOKEN_REUSE_MS })
    return token
  }

  private async authed(path: string, body: unknown) {
    const token = await this.getToken()
    // The docs' samples send the raw id_token as Authorization.
    return this.post(path, body, { Authorization: token, 'X-App-Key': this.appKey })
  }

  async createOrder(params: CreateOrderParams): Promise<GatewayOrder> {
    const data = await this.authed('/payment/create', {
      payerReference: params.customerPhone || params.receipt,
      callbackURL: gatewayCallbackUrl('bkash', params.returnToken),
      amount: params.amount.toFixed(2),
      currency: 'BDT',
      intent: 'sale',
      merchantInvoiceNumber: params.receipt,
    })

    const paymentId = str(data.paymentId) || str(data.paymentID)
    const redirectUrl = str(data.bkashURL) || str(data.bKashURL)
    if (!paymentId || !redirectUrl) throw bkashError(data, 'bKash create payment failed')

    return {
      orderId: paymentId,
      amount: Math.round(params.amount * 100),
      currency: 'BDT',
      receipt: params.receipt,
      provider: 'bkash',
      status: str(data.transactionStatus) || 'Initiated',
      metadata: { redirectUrl, paymentId },
    }
  }

  private toResult(data: BkashResponse, paymentId: string): VerifyPaymentResult | null {
    if (data.transactionStatus !== 'Completed') return null
    const amount = parseFloat(String(data.amount ?? ''))
    return {
      verified: true,
      transactionId: str(data.trxId) || str(data.trxID) || paymentId,
      status: 'COMPLETED',
      amount: Number.isFinite(amount) ? amount : undefined,
      method: 'bkash',
    }
  }

  /** Execute the approved payment; fall back to Query Payment if that does not confirm it. */
  async verifyPayment(params: VerifyPaymentParams): Promise<VerifyPaymentResult> {
    const paymentId = String(params.orderId)

    try {
      const executed = this.toResult(
        await this.authed('/payment/execute', { paymentId }),
        paymentId
      )
      if (executed) return executed
    } catch {
      // Timeout, "already completed" (2062) and similar: the query below is authoritative.
    }

    const queried = await this.authed('/query/payment', { paymentId })
    return (
      this.toResult(queried, paymentId) ?? {
        verified: false,
        transactionId: paymentId,
        status: str(queried.transactionStatus) || 'FAILED',
      }
    )
  }

  /** bKash's URL checkout has no signed webhook; payments are confirmed by execute/query. */
  verifyWebhook(_body: string, _signature: string, _secret: string): boolean {
    return false
  }

  getCheckoutConfig(order: GatewayOrder, _credentials: GatewayCredentials): CheckoutConfig {
    return {
      provider: 'bkash',
      redirectUrl: (order.metadata?.redirectUrl as string) || '',
      paymentId: order.orderId,
    }
  }

  async initiateRefund(params: RefundParams): Promise<RefundResult> {
    if (!params.transactionId) throw new Error('bKash refund needs the original trxID')
    const data = await this.authed('/refund/payment/transaction', {
      paymentId: params.paymentId,
      trxId: params.transactionId,
      refundAmount: params.amount.toFixed(2),
      sku: 'dental-service',
      reason: params.reason || 'Refund requested',
    })
    const refundId = str(data.refundTrxId) || str(data.refundTrxID)
    if (!refundId) throw bkashError(data, 'bKash refund failed')
    return {
      success: data.refundTransactionStatus === 'Completed',
      refundId,
      status: str(data.refundTransactionStatus) || 'PENDING',
      amount: parseFloat(String(data.refundAmount ?? params.amount)),
    }
  }
}
