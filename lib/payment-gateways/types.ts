/**
 * Common interface for all payment gateway adapters.
 * Each hospital connects their own merchant account.
 */

export interface GatewayOrder {
  orderId: string // Gateway's order/transaction ID
  amount: number // Amount in smallest currency unit (paise)
  currency: string
  receipt: string // Our invoice reference
  provider: string // razorpay / phonepe / paytm / bkash / sslcommerz
  status: string
  metadata?: Record<string, unknown>
}

export interface CreateOrderParams {
  amount: number // Amount in major units (rupees/taka, not paise/poisha)
  currency: string
  invoiceId: string
  receipt: string // Invoice number
  customerName?: string
  customerEmail?: string
  customerPhone?: string
  /**
   * Where a redirect-based gateway (bKash, SSLCommerz) sends the payer back:
   * a payment-link token for the public /pay page, or omitted for the dashboard.
   */
  returnToken?: string
}

export interface VerifyPaymentParams {
  orderId: string // Gateway order ID
  paymentId: string // Gateway payment ID
  signature: string // Signature for verification
  [key: string]: unknown // Provider-specific extra fields
}

export interface VerifyPaymentResult {
  verified: boolean
  transactionId: string
  status: string
  amount?: number
  method?: string
}

export interface CheckoutConfig {
  provider: string
  [key: string]: unknown // Provider-specific config
}

export interface RefundParams {
  paymentId: string
  amount: number // Amount in major units (rupees/taka)
  reason?: string
  /** Gateway transaction id (bKash trxID, SSLCommerz bank_tran_id), where the refund API needs it. */
  transactionId?: string
}

export interface RefundResult {
  success: boolean
  refundId: string
  status: string
  amount: number
}

export interface GatewayCredentials {
  provider: string
  isLiveMode: boolean
  // Razorpay
  razorpayKeyId?: string
  razorpayKeySecret?: string
  // PhonePe
  phonepeMerchantId?: string
  phonepeSaltKey?: string
  phonepeSaltIndex?: string
  // Paytm
  paytmMid?: string
  paytmMerchantKey?: string
  paytmWebsite?: string
  // bKash (tokenized checkout)
  bkashAppKey?: string
  bkashAppSecret?: string
  bkashUsername?: string
  bkashPassword?: string
  // SSLCommerz
  sslcommerzStoreId?: string
  sslcommerzStorePassword?: string
  // Webhook
  webhookSecret?: string
}

export interface PaymentGateway {
  createOrder(params: CreateOrderParams): Promise<GatewayOrder>
  verifyPayment(params: VerifyPaymentParams): Promise<VerifyPaymentResult>
  verifyWebhook(body: string, signature: string, secret: string): boolean
  getCheckoutConfig(order: GatewayOrder, credentials: GatewayCredentials): CheckoutConfig
  initiateRefund(params: RefundParams): Promise<RefundResult>
}
