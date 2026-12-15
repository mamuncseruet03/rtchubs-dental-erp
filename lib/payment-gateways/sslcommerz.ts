import { createHash, randomBytes } from 'crypto'
import { signaturesMatch } from './signature'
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
import { gatewayCallbackUrl, gatewayIpnUrl } from './callback-url'

/**
 * SSLCommerz hosted checkout (API v4).
 *
 * Flow: create session (gwprocess/v4/api.php) → redirect the payer to
 * GatewayPageURL → SSLCommerz POSTs to success/fail/cancel URLs and the IPN
 * URL with tran_id + val_id → confirm with the Order Validation API before
 * settling. Never trust the posted fields on their own.
 *
 * Endpoints per SSLCommerz's v4 developer docs (developer.sslcommerz.com/doc/v4),
 * as listed in search results on 2026-12-14; the docs host itself was not
 * reachable from this machine, so field-level details should be rechecked in
 * the sandbox.
 */
export const SSLCOMMERZ_SANDBOX_BASE_URL = 'https://sandbox.sslcommerz.com'
export const SSLCOMMERZ_LIVE_BASE_URL = 'https://securepay.sslcommerz.com'

type SslResponse = Record<string, unknown>

function str(value: unknown): string | undefined {
  return typeof value === 'string' && value ? value : undefined
}

const md5 = (value: string) => createHash('md5').update(value).digest('hex')

export class SslcommerzGateway implements PaymentGateway {
  private storeId: string
  private storePassword: string
  private baseUrl: string

  constructor(credentials: GatewayCredentials) {
    if (!credentials.sslcommerzStoreId || !credentials.sslcommerzStorePassword) {
      throw new Error('SSLCommerz credentials (store ID, store password) are required')
    }
    this.storeId = credentials.sslcommerzStoreId
    this.storePassword = credentials.sslcommerzStorePassword
    this.baseUrl = credentials.isLiveMode ? SSLCOMMERZ_LIVE_BASE_URL : SSLCOMMERZ_SANDBOX_BASE_URL
  }

  async createOrder(params: CreateOrderParams): Promise<GatewayOrder> {
    const tranId = `SSL${Date.now()}${randomBytes(3).toString('hex').toUpperCase()}`
    const callbackUrl = gatewayCallbackUrl('sslcommerz', params.returnToken)

    const form = new URLSearchParams({
      store_id: this.storeId,
      store_passwd: this.storePassword,
      total_amount: params.amount.toFixed(2),
      currency: 'BDT',
      tran_id: tranId,
      success_url: callbackUrl,
      fail_url: callbackUrl,
      cancel_url: callbackUrl,
      ipn_url: gatewayIpnUrl('sslcommerz'),
      cus_name: params.customerName || 'Patient',
      cus_email: params.customerEmail || 'no-email@example.com',
      cus_add1: 'N/A',
      cus_city: 'Dhaka',
      cus_country: 'Bangladesh',
      cus_phone: params.customerPhone || 'N/A',
      shipping_method: 'NO',
      product_name: `Invoice ${params.receipt}`,
      product_category: 'Healthcare',
      product_profile: 'non-physical-goods',
      value_a: params.invoiceId,
    })

    const res = await fetch(`${this.baseUrl}/gwprocess/v4/api.php`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    })
    const data = (await res.json().catch(() => ({}))) as SslResponse
    const redirectUrl = str(data.GatewayPageURL)
    if (!res.ok || data.status !== 'SUCCESS' || !redirectUrl) {
      throw new Error(str(data.failedreason) || `SSLCommerz session failed (${res.status})`)
    }

    return {
      orderId: tranId,
      amount: Math.round(params.amount * 100),
      currency: 'BDT',
      receipt: params.receipt,
      provider: 'sslcommerz',
      status: 'CREATED',
      metadata: { redirectUrl, sessionKey: str(data.sessionkey) },
    }
  }

  /**
   * Confirm a transaction with the Order Validation API. `orderId` is our
   * tran_id, `paymentId` the val_id SSLCommerz posted back.
   */
  async verifyPayment(params: VerifyPaymentParams): Promise<VerifyPaymentResult> {
    const valId = String(params.paymentId || '')
    if (!valId) return { verified: false, transactionId: '', status: 'FAILED' }

    const query = new URLSearchParams({
      val_id: valId,
      store_id: this.storeId,
      store_passwd: this.storePassword,
      format: 'json',
    })
    const res = await fetch(`${this.baseUrl}/validator/api/validationserverAPI.php?${query}`)
    const data = (await res.json().catch(() => ({}))) as SslResponse
    const status = str(data.status) || 'FAILED'

    // A val_id for a different order must never settle this one.
    if ((status !== 'VALID' && status !== 'VALIDATED') || data.tran_id !== params.orderId) {
      return { verified: false, transactionId: valId, status }
    }

    const amount = parseFloat(String(data.currency_amount ?? data.amount ?? ''))
    return {
      verified: true,
      transactionId: str(data.bank_tran_id) || valId,
      status: 'COMPLETED',
      amount: Number.isFinite(amount) ? amount : undefined,
      method: str(data.card_type) || 'sslcommerz',
    }
  }

  /**
   * IPN integrity check: verify_sign = md5 of the fields named in verify_key,
   * plus store_passwd=md5(store password), sorted by key and joined as
   * key=value&…. Defence in depth only — settlement still goes through
   * verifyPayment (the Order Validation API).
   */
  verifyWebhook(body: string, _signature: string, _secret: string): boolean {
    const fields = new URLSearchParams(body)
    const verifySign = fields.get('verify_sign')
    const verifyKey = fields.get('verify_key')
    if (!verifySign || !verifyKey) return false

    const pairs: Record<string, string> = { store_passwd: md5(this.storePassword) }
    for (const key of verifyKey.split(',')) pairs[key] = fields.get(key) ?? ''
    const hashString = Object.keys(pairs)
      .sort()
      .map((key) => `${key}=${pairs[key]}`)
      .join('&')
    return signaturesMatch(md5(hashString), verifySign)
  }

  getCheckoutConfig(order: GatewayOrder, _credentials: GatewayCredentials): CheckoutConfig {
    return {
      provider: 'sslcommerz',
      redirectUrl: (order.metadata?.redirectUrl as string) || '',
      tranId: order.orderId,
    }
  }

  async initiateRefund(params: RefundParams): Promise<RefundResult> {
    if (!params.transactionId) throw new Error('SSLCommerz refund needs the bank_tran_id')
    const query = new URLSearchParams({
      bank_tran_id: params.transactionId,
      refund_amount: params.amount.toFixed(2),
      refund_remarks: params.reason || 'Refund requested',
      store_id: this.storeId,
      store_passwd: this.storePassword,
      format: 'json',
    })
    const res = await fetch(
      `${this.baseUrl}/validator/api/merchantTransIDvalidationAPI.php?${query}`
    )
    const data = (await res.json().catch(() => ({}))) as SslResponse
    return {
      success: data.status === 'success',
      refundId: str(data.refund_ref_id) || '',
      status: str(data.status) || 'FAILED',
      amount: params.amount,
    }
  }
}
