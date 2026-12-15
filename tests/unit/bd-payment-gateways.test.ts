import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createHash } from 'crypto'
import { BkashGateway, clearBkashTokenCache } from '@/lib/payment-gateways/bkash'
import { SslcommerzGateway } from '@/lib/payment-gateways/sslcommerz'
import { parseReturnSegment, returnSegment } from '@/lib/payment-gateways/callback-url'
import type { CreateOrderParams, GatewayCredentials } from '@/lib/payment-gateways/types'

const ORDER: CreateOrderParams = {
  amount: 1180,
  currency: 'BDT',
  invoiceId: 'inv_1',
  receipt: 'INV-1001',
  customerName: 'Rahim Uddin',
  customerEmail: 'rahim@example.com',
  customerPhone: '01700000000',
  returnToken: 'a'.repeat(48),
}

const mockFetch = vi.fn()
const json = (body: unknown, ok = true, status = 200) => ({
  ok,
  status,
  json: async () => body,
})

beforeEach(() => {
  vi.stubGlobal('fetch', mockFetch)
  mockFetch.mockReset()
  clearBkashTokenCache()
  process.env.NEXTAUTH_URL = 'https://clinic.example.com'
})

const md5 = (v: string) => createHash('md5').update(v).digest('hex')

// ==========================================================================
// bKash
// ==========================================================================

describe('BkashGateway', () => {
  const creds: GatewayCredentials = {
    provider: 'BKASH',
    isLiveMode: false,
    bkashAppKey: 'app-key',
    bkashAppSecret: 'app-secret',
    bkashUsername: 'merchant',
    bkashPassword: 'pw',
  }
  const grant = json({ statusCode: '0000', id_token: 'tok-123', expires_in: 3600 })

  it('requires all four credentials', () => {
    expect(() => new BkashGateway({ ...creds, bkashPassword: undefined })).toThrow(/bKash/)
  })

  it('grants a token, then creates a payment with the callback URL', async () => {
    mockFetch.mockResolvedValueOnce(grant).mockResolvedValueOnce(
      json({
        paymentId: 'PAY123',
        bkashURL: 'https://sandbox.payment.bkash.com/?paymentId=PAY123',
        transactionStatus: 'Initiated',
      })
    )

    const order = await new BkashGateway(creds).createOrder(ORDER)

    const [grantUrl, grantInit] = mockFetch.mock.calls[0]
    expect(grantUrl).toBe('https://tokenized.sandbox.bka.sh/v2/tokenized-checkout/auth/grant-token')
    expect(grantInit.headers).toMatchObject({ username: 'merchant', password: 'pw' })
    expect(JSON.parse(grantInit.body)).toEqual({ app_key: 'app-key', app_secret: 'app-secret' })

    const [createUrl, createInit] = mockFetch.mock.calls[1]
    expect(createUrl).toMatch(/\/payment\/create$/)
    expect(createInit.headers).toMatchObject({ Authorization: 'tok-123', 'X-App-Key': 'app-key' })
    const body = JSON.parse(createInit.body)
    expect(body).toMatchObject({
      amount: '1180.00',
      currency: 'BDT',
      intent: 'sale',
      merchantInvoiceNumber: 'INV-1001',
      payerReference: '01700000000',
    })
    expect(body.callbackURL).toBe(
      `https://clinic.example.com/api/payments/callback/bkash/link-${'a'.repeat(48)}`
    )

    expect(order).toMatchObject({ orderId: 'PAY123', provider: 'bkash', currency: 'BDT' })
    expect(new BkashGateway(creds).getCheckoutConfig(order, creds)).toMatchObject({
      provider: 'bkash',
      redirectUrl: 'https://sandbox.payment.bkash.com/?paymentId=PAY123',
    })
  })

  it('reuses the grant token (bKash rate-limits grant calls)', async () => {
    mockFetch
      .mockResolvedValueOnce(grant)
      .mockResolvedValue(json({ paymentId: 'P', bkashURL: 'https://x' }))
    const gw = new BkashGateway(creds)
    await gw.createOrder(ORDER)
    await gw.createOrder(ORDER)
    const grantCalls = mockFetch.mock.calls.filter(([u]) => String(u).endsWith('/grant-token'))
    expect(grantCalls).toHaveLength(1)
  })

  it('fails create when bKash returns an error body', async () => {
    mockFetch
      .mockResolvedValueOnce(grant)
      .mockResolvedValueOnce(json({ externalCode: '2001', errorMessageEn: 'Invalid App Key' }))
    await expect(new BkashGateway(creds).createOrder(ORDER)).rejects.toThrow('Invalid App Key')
  })

  it('verifies via execute when the payment completes', async () => {
    mockFetch
      .mockResolvedValueOnce(grant)
      .mockResolvedValueOnce(
        json({ paymentId: 'PAY123', trxId: 'TRX9', transactionStatus: 'Completed', amount: '1180' })
      )
    const result = await new BkashGateway(creds).verifyPayment({
      orderId: 'PAY123',
      paymentId: 'PAY123',
      signature: '',
    })
    expect(result).toMatchObject({ verified: true, transactionId: 'TRX9', amount: 1180 })
    expect(JSON.parse(mockFetch.mock.calls[1][1].body)).toEqual({ paymentId: 'PAY123' })
  })

  it('falls back to query payment when execute does not confirm', async () => {
    mockFetch
      .mockResolvedValueOnce(grant)
      .mockResolvedValueOnce(
        json({ externalCode: '2062', errorMessageEn: 'already completed' }, false, 400)
      )
      .mockResolvedValueOnce(
        json({ paymentId: 'PAY123', trxId: 'TRX9', transactionStatus: 'Completed', amount: '500' })
      )
    const result = await new BkashGateway(creds).verifyPayment({
      orderId: 'PAY123',
      paymentId: 'PAY123',
      signature: '',
    })
    expect(mockFetch.mock.calls[2][0]).toMatch(/\/query\/payment$/)
    expect(result).toMatchObject({ verified: true, amount: 500 })
  })

  it('does not verify an initiated (unpaid) payment', async () => {
    mockFetch
      .mockResolvedValueOnce(grant)
      .mockResolvedValueOnce(json({ transactionStatus: 'Initiated' }))
      .mockResolvedValueOnce(json({ transactionStatus: 'Initiated' }))
    const result = await new BkashGateway(creds).verifyPayment({
      orderId: 'PAY123',
      paymentId: 'PAY123',
      signature: '',
    })
    expect(result.verified).toBe(false)
  })

  it('never trusts a webhook (none exists for URL checkout)', () => {
    expect(new BkashGateway(creds).verifyWebhook('{}', 'sig', 'secret')).toBe(false)
  })
})

// ==========================================================================
// SSLCommerz
// ==========================================================================

describe('SslcommerzGateway', () => {
  const creds: GatewayCredentials = {
    provider: 'SSLCOMMERZ',
    isLiveMode: false,
    sslcommerzStoreId: 'teststore',
    sslcommerzStorePassword: 'storepw',
  }

  it('requires store ID and password', () => {
    expect(() => new SslcommerzGateway({ ...creds, sslcommerzStoreId: undefined })).toThrow()
  })

  it('creates a session and returns the gateway page', async () => {
    mockFetch.mockResolvedValueOnce(
      json({
        status: 'SUCCESS',
        GatewayPageURL: 'https://sandbox.sslcommerz.com/EasyCheckOut/abc',
        sessionkey: 'abc',
      })
    )
    const order = await new SslcommerzGateway(creds).createOrder(ORDER)

    const [url, init] = mockFetch.mock.calls[0]
    expect(url).toBe('https://sandbox.sslcommerz.com/gwprocess/v4/api.php')
    const form = new URLSearchParams(init.body)
    expect(form.get('store_id')).toBe('teststore')
    expect(form.get('total_amount')).toBe('1180.00')
    expect(form.get('currency')).toBe('BDT')
    expect(form.get('tran_id')).toBe(order.orderId)
    expect(form.get('success_url')).toBe(
      `https://clinic.example.com/api/payments/callback/sslcommerz/link-${'a'.repeat(48)}`
    )
    expect(form.get('ipn_url')).toBe(
      'https://clinic.example.com/api/payments/callback/sslcommerz/ipn'
    )
    expect(order).toMatchObject({
      provider: 'sslcommerz',
      metadata: { redirectUrl: expect.any(String) },
    })
  })

  it('uses the live host in live mode', async () => {
    mockFetch.mockResolvedValueOnce(json({ status: 'SUCCESS', GatewayPageURL: 'https://x' }))
    await new SslcommerzGateway({ ...creds, isLiveMode: true }).createOrder(ORDER)
    expect(mockFetch.mock.calls[0][0]).toBe('https://securepay.sslcommerz.com/gwprocess/v4/api.php')
  })

  it('surfaces the failure reason', async () => {
    mockFetch.mockResolvedValueOnce(json({ status: 'FAILED', failedreason: 'Store is inactive' }))
    await expect(new SslcommerzGateway(creds).createOrder(ORDER)).rejects.toThrow(
      'Store is inactive'
    )
  })

  it('validates with the Order Validation API', async () => {
    mockFetch.mockResolvedValueOnce(
      json({
        status: 'VALID',
        tran_id: 'SSL1',
        amount: '1180.00',
        currency_amount: '1180.00',
        bank_tran_id: 'BANK1',
        card_type: 'BKASH-BKash',
      })
    )
    const result = await new SslcommerzGateway(creds).verifyPayment({
      orderId: 'SSL1',
      paymentId: 'VAL1',
      signature: '',
    })
    const url = new URL(mockFetch.mock.calls[0][0])
    expect(url.pathname).toBe('/validator/api/validationserverAPI.php')
    expect(url.searchParams.get('val_id')).toBe('VAL1')
    expect(url.searchParams.get('format')).toBe('json')
    expect(result).toMatchObject({ verified: true, transactionId: 'BANK1', amount: 1180 })
  })

  it('rejects a valid val_id that belongs to another order', async () => {
    mockFetch.mockResolvedValueOnce(json({ status: 'VALID', tran_id: 'OTHER', amount: '10' }))
    const result = await new SslcommerzGateway(creds).verifyPayment({
      orderId: 'SSL1',
      paymentId: 'VAL1',
      signature: '',
    })
    expect(result.verified).toBe(false)
  })

  it('rejects an invalid transaction', async () => {
    mockFetch.mockResolvedValueOnce(json({ status: 'INVALID_TRANSACTION' }))
    const result = await new SslcommerzGateway(creds).verifyPayment({
      orderId: 'SSL1',
      paymentId: 'VAL1',
      signature: '',
    })
    expect(result).toMatchObject({ verified: false, status: 'INVALID_TRANSACTION' })
  })

  it('checks the IPN verify_sign hash', () => {
    const fields: Record<string, string> = {
      tran_id: 'SSL1',
      val_id: 'VAL1',
      amount: '1180.00',
      status: 'VALID',
    }
    const verifyKey = Object.keys(fields).join(',')
    const toHash = { ...fields, store_passwd: md5('storepw') }
    const hashString = Object.keys(toHash)
      .sort()
      .map((k) => `${k}=${toHash[k as keyof typeof toHash]}`)
      .join('&')
    const body = new URLSearchParams({
      ...fields,
      verify_key: verifyKey,
      verify_sign: md5(hashString),
    }).toString()

    const gw = new SslcommerzGateway(creds)
    expect(gw.verifyWebhook(body, '', '')).toBe(true)
    expect(gw.verifyWebhook(body.replace('1180.00', '1.00'), '', '')).toBe(false)
  })
})

// ==========================================================================
// Callback return targets
// ==========================================================================

describe('callback return segment', () => {
  it('round-trips a payment-link token', () => {
    const token = 'ab'.repeat(24)
    expect(parseReturnSegment(returnSegment(token))).toEqual({ linkToken: token, isIpn: false })
  })

  it('treats no token as the dashboard and recognises the IPN', () => {
    expect(returnSegment()).toBe('dashboard')
    expect(parseReturnSegment('dashboard')).toEqual({ isIpn: false })
    expect(parseReturnSegment('ipn')).toEqual({ isIpn: true })
  })

  it('refuses a token with unexpected characters', () => {
    expect(parseReturnSegment('link-..%2F..%2Fadmin').linkToken).toBeUndefined()
  })
})
