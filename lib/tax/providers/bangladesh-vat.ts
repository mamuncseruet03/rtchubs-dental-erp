import type { TaxContext, TaxProvider, TaxResult } from '../types'
import { round2 } from '../types'

/**
 * Default VAT rate for Bangladesh clinics when the clinic has not set its own
 * (`billing.vatRate`). 15% is the standard rate under the VAT and
 * Supplementary Duty Act 2012, but medical and dental services may be exempt
 * or reduced-rate — each clinic must confirm its rate with an accountant.
 */
export const BANGLADESH_VAT_DEFAULT_RATE = 15

/**
 * Single-component VAT for Bangladesh. Same shape and rounding as the EU VAT
 * provider: one 'VAT' component, amounts rounded to 2 dp.
 */
export const bangladeshVatProvider: TaxProvider = {
  country: 'BD',

  calculate(taxableAmount: number, context: TaxContext = {}): TaxResult {
    const configured = context.rates?.vatRate
    const rate =
      typeof configured === 'number' && Number.isFinite(configured) && configured >= 0
        ? configured
        : BANGLADESH_VAT_DEFAULT_RATE
    const amount = round2((taxableAmount * rate) / 100)

    return {
      taxableAmount: round2(taxableAmount),
      components: [{ code: 'VAT', label: 'VAT', rate, amount }],
      totalTax: amount,
      grandTotal: round2(taxableAmount + amount),
    }
  },
}
