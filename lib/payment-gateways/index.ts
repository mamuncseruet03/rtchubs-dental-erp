import { prisma } from '@/lib/prisma'
import { decrypt } from '@/lib/encryption'
import { RazorpayGateway } from './razorpay'
import { PhonePeGateway } from './phonepe'
import { PaytmGateway } from './paytm'
import { BkashGateway } from './bkash'
import { SslcommerzGateway } from './sslcommerz'
import type { PaymentGateway, GatewayCredentials } from './types'

export type { PaymentGateway, GatewayCredentials }
export type {
  GatewayOrder,
  CheckoutConfig,
  VerifyPaymentParams,
  VerifyPaymentResult,
} from './types'

export type GatewayProvider = 'RAZORPAY' | 'PHONEPE' | 'PAYTM' | 'BKASH' | 'SSLCOMMERZ'

/** Bangladeshi gateways. A clinic can have both configured at once. */
export const BD_PROVIDERS: GatewayProvider[] = ['BKASH', 'SSLCOMMERZ']

type GatewayConfigRow = NonNullable<
  Awaited<ReturnType<typeof prisma.paymentGatewayConfig.findUnique>>
>

const dec = (value: string | null) => (value ? decrypt(value) : undefined)

/** Decrypted credentials for one provider from the clinic's config row. */
function credentialsFor(config: GatewayConfigRow, provider: GatewayProvider): GatewayCredentials {
  const credentials: GatewayCredentials = {
    provider,
    isLiveMode: config.isLiveMode,
    webhookSecret: config.webhookSecret || undefined,
  }

  switch (provider) {
    case 'RAZORPAY':
      credentials.razorpayKeyId = config.razorpayKeyId || undefined
      credentials.razorpayKeySecret = dec(config.razorpayKeySecret)
      break
    case 'PHONEPE':
      credentials.phonepeMerchantId = config.phonepeMerchantId || undefined
      credentials.phonepeSaltKey = dec(config.phonepeSaltKey)
      credentials.phonepeSaltIndex = config.phonepeSaltIndex || undefined
      break
    case 'PAYTM':
      credentials.paytmMid = config.paytmMid || undefined
      credentials.paytmMerchantKey = dec(config.paytmMerchantKey)
      credentials.paytmWebsite = config.paytmWebsite || undefined
      break
    case 'BKASH':
      credentials.bkashAppKey = config.bkashAppKey || undefined
      credentials.bkashAppSecret = dec(config.bkashAppSecret)
      credentials.bkashUsername = config.bkashUsername || undefined
      credentials.bkashPassword = dec(config.bkashPassword)
      break
    case 'SSLCOMMERZ':
      credentials.sslcommerzStoreId = config.sslcommerzStoreId || undefined
      credentials.sslcommerzStorePassword = dec(config.sslcommerzStorePassword)
      break
  }
  return credentials
}

/** Whether the stored row has every credential the provider needs (no decryption). */
export function hasCredentials(config: GatewayConfigRow, provider: GatewayProvider): boolean {
  switch (provider) {
    case 'RAZORPAY':
      return !!(config.razorpayKeyId && config.razorpayKeySecret)
    case 'PHONEPE':
      return !!(config.phonepeMerchantId && config.phonepeSaltKey)
    case 'PAYTM':
      return !!(config.paytmMid && config.paytmMerchantKey)
    case 'BKASH':
      return !!(
        config.bkashAppKey &&
        config.bkashAppSecret &&
        config.bkashUsername &&
        config.bkashPassword
      )
    case 'SSLCOMMERZ':
      return !!(config.sslcommerzStoreId && config.sslcommerzStorePassword)
  }
}

/**
 * Get the payment gateway adapter for a hospital.
 * Reads credentials from DB, decrypts secrets, returns the correct adapter.
 *
 * With `provider`, returns that gateway if the clinic has enabled payments and
 * stored its credentials (Bangladeshi clinics can offer bKash and SSLCommerz
 * side by side). Without it, returns the clinic's primary provider.
 */
export async function getGateway(
  hospitalId: string,
  provider?: GatewayProvider
): Promise<{
  gateway: PaymentGateway
  credentials: GatewayCredentials
} | null> {
  const config = await prisma.paymentGatewayConfig.findUnique({
    where: { hospitalId },
  })

  if (!config || !config.isEnabled) {
    return null
  }

  const chosen = provider ?? (config.provider as GatewayProvider)
  if (provider && provider !== config.provider && !hasCredentials(config, provider)) {
    return null
  }

  const credentials = credentialsFor(config, chosen)
  const gateway = createGateway(credentials)
  return { gateway, credentials }
}

/**
 * Which Bangladeshi gateways a clinic can take payments through right now.
 * "Configured" means payments are enabled and every credential is stored.
 */
export async function getBdGatewayStatus(
  hospitalId: string
): Promise<Record<'bkash' | 'sslcommerz', boolean>> {
  const config = await prisma.paymentGatewayConfig.findUnique({ where: { hospitalId } })
  const ready = (p: GatewayProvider) => !!config && config.isEnabled && hasCredentials(config, p)
  return { bkash: ready('BKASH'), sslcommerz: ready('SSLCOMMERZ') }
}

/**
 * Create a gateway adapter instance from credentials.
 */
export function createGateway(credentials: GatewayCredentials): PaymentGateway {
  switch (credentials.provider) {
    case 'RAZORPAY':
      return new RazorpayGateway(credentials)
    case 'PHONEPE':
      return new PhonePeGateway(credentials)
    case 'PAYTM':
      return new PaytmGateway(credentials)
    case 'BKASH':
      return new BkashGateway(credentials)
    case 'SSLCOMMERZ':
      return new SslcommerzGateway(credentials)
    default:
      throw new Error(`Unsupported payment provider: ${credentials.provider}`)
  }
}
