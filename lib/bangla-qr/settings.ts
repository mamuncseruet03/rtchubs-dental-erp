import { prisma } from '@/lib/prisma'
import { missingMerchantFields, type BanglaQrMerchant } from './emv'

/**
 * Bangla QR merchant details live in the clinic's settings (category
 * `payments`), as `payments.banglaQr.<field>`. None of them is secret: they
 * are printed inside every QR code.
 */
export const BANGLA_QR_PREFIX = 'payments.banglaQr.'

export const BANGLA_QR_FIELDS = [
  'templateId',
  'guid',
  'merchantAccount',
  'templateRaw',
  'mcc',
  'merchantName',
  'merchantCity',
  'postalCode',
] as const satisfies readonly (keyof BanglaQrMerchant)[]

/** The clinic's Bangla QR merchant details, or null until every required field is set. */
export async function getBanglaQrMerchant(hospitalId: string): Promise<BanglaQrMerchant | null> {
  const rows = await prisma.setting.findMany({
    where: { hospitalId, key: { startsWith: BANGLA_QR_PREFIX } },
    select: { key: true, value: true },
  })
  const merchant: Partial<BanglaQrMerchant> = {}
  for (const row of rows) {
    const field = row.key.slice(BANGLA_QR_PREFIX.length) as (typeof BANGLA_QR_FIELDS)[number]
    if ((BANGLA_QR_FIELDS as readonly string[]).includes(field) && row.value.trim()) {
      merchant[field] = row.value.trim()
    }
  }
  return missingMerchantFields(merchant).length === 0 ? (merchant as BanglaQrMerchant) : null
}
