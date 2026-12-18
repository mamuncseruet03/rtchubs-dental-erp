import { prisma } from '@/lib/prisma'

/** Setting key holding a clinic's VAT rate (percent), saved from Settings → Billing. */
export const VAT_RATE_SETTING_KEY = 'billing.vatRate'

/** Countries whose tax provider reads the clinic's `billing.vatRate`. */
const VAT_RATE_COUNTRIES = new Set(['BD'])

/**
 * The clinic's configured VAT rate, or undefined to let the tax provider use
 * its default (15% for Bangladesh). Only looked up for VAT countries, so GST
 * clinics pay no extra query. Server-only.
 */
export async function getClinicVatRate(
  hospitalId: string,
  country: string | null | undefined
): Promise<number | undefined> {
  if (!VAT_RATE_COUNTRIES.has((country || '').toUpperCase())) return undefined
  const setting = await prisma.setting.findFirst({
    where: { hospitalId, key: VAT_RATE_SETTING_KEY },
    select: { value: true },
  })
  if (!setting) return undefined
  const rate = parseFloat(setting.value)
  return Number.isFinite(rate) && rate >= 0 ? rate : undefined
}
