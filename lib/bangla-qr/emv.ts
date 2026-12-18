/**
 * EMVCo Merchant-Presented Mode (MPM) QR payloads, as used by Bangla QR.
 *
 * Bangla QR follows the EMVCo MPM specification (Bangladesh Bank PSD circular
 * No. 01, 6 Jan 2021). The layout is a flat list of TLV fields — 2-digit ID,
 * 2-digit length, value — ending in a CRC-16/CCITT-FALSE checksum (field 63).
 *
 * The merchant account template (one of IDs 26–51), its GUID and the merchant
 * ID inside it are assigned by the clinic's bank or payment service provider;
 * nothing here invents them. Currency is 050 (BDT, ISO 4217 numeric) and
 * country BD.
 */

export const BDT_NUMERIC_CURRENCY = '050'
export const BANGLADESH_COUNTRY = 'BD'

export interface BanglaQrMerchant {
  /** Merchant account template ID from the bank/PSP, 26–51. */
  templateId: string
  /** Sub-field 00 of the template: the scheme GUID/AID from the bank/PSP. */
  guid: string
  /** Sub-field 01 of the template: the merchant account / ID from the bank/PSP. */
  merchantAccount: string
  /**
   * Optional complete template value (all sub-fields, already TLV-encoded) for
   * acquirers whose template has more than GUID + account. Used as-is.
   */
  templateRaw?: string
  /** ISO 18245 merchant category code; 8021 is dentists and orthodontists. */
  mcc: string
  /** Up to 25 characters. */
  merchantName: string
  /** Up to 15 characters. */
  merchantCity: string
  postalCode?: string
}

export interface BanglaQrPayment {
  /** Dynamic QR: amount in taka. Omit for a static QR the payer types into. */
  amount?: number
  /** Invoice number (field 62, sub-field 01). */
  billNumber?: string
  /** Free reference (field 62, sub-field 05). */
  referenceLabel?: string
}

/** CRC-16/CCITT-FALSE: poly 0x1021, init 0xFFFF, no reflection, no final XOR. */
export function crc16CcittFalse(input: string): string {
  let crc = 0xffff
  const bytes = new TextEncoder().encode(input)
  for (const byte of bytes) {
    crc ^= byte << 8
    for (let i = 0; i < 8; i++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0')
}

/** One TLV field. Lengths are counted in characters, max 99. */
export function tlv(id: string, value: string): string {
  if (!/^\d{2}$/.test(id)) throw new Error(`Invalid EMV field ID: ${id}`)
  if (value.length === 0) throw new Error(`EMV field ${id} is empty`)
  if (value.length > 99) throw new Error(`EMV field ${id} is longer than 99 characters`)
  return `${id}${String(value.length).padStart(2, '0')}${value}`
}

/** Characters EMVCo allows in name/city fields; trims to the field limit. */
function clean(value: string, max: number): string {
  return value
    .normalize('NFKD')
    .replace(/[^\x20-\x7E]/g, '')
    .trim()
    .slice(0, max)
}

/** Format a taka amount for field 54: digits, '.', two decimals. */
export function formatEmvAmount(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('QR amount must be positive')
  const value = amount.toFixed(2)
  if (value.length > 13) throw new Error('QR amount is too large')
  return value
}

/** Which merchant fields are still missing (empty array = ready). */
export function missingMerchantFields(merchant: Partial<BanglaQrMerchant>): string[] {
  const missing: string[] = []
  const templateId = Number(merchant.templateId)
  if (!Number.isInteger(templateId) || templateId < 26 || templateId > 51)
    missing.push('templateId')
  if (!merchant.templateRaw && !merchant.guid) missing.push('guid')
  if (!merchant.templateRaw && !merchant.merchantAccount) missing.push('merchantAccount')
  if (!/^\d{4}$/.test(merchant.mcc || '')) missing.push('mcc')
  if (!merchant.merchantName?.trim()) missing.push('merchantName')
  if (!merchant.merchantCity?.trim()) missing.push('merchantCity')
  return missing
}

/** Build a Bangla QR (EMVCo MPM) payload string. */
export function buildBanglaQrPayload(
  merchant: BanglaQrMerchant,
  payment: BanglaQrPayment = {}
): string {
  const missing = missingMerchantFields(merchant)
  if (missing.length) throw new Error(`Bangla QR merchant details missing: ${missing.join(', ')}`)

  const template =
    merchant.templateRaw?.trim() ||
    tlv('00', merchant.guid.trim()) + tlv('01', merchant.merchantAccount.trim())

  const dynamic = payment.amount !== undefined
  let payload =
    tlv('00', '01') +
    tlv('01', dynamic ? '12' : '11') +
    tlv(String(Number(merchant.templateId)).padStart(2, '0'), template) +
    tlv('52', merchant.mcc) +
    tlv('53', BDT_NUMERIC_CURRENCY) +
    (dynamic ? tlv('54', formatEmvAmount(payment.amount as number)) : '') +
    tlv('58', BANGLADESH_COUNTRY) +
    tlv('59', clean(merchant.merchantName, 25)) +
    tlv('60', clean(merchant.merchantCity, 15)) +
    (merchant.postalCode?.trim() ? tlv('61', clean(merchant.postalCode, 10)) : '')

  const additional =
    (payment.billNumber ? tlv('01', clean(payment.billNumber, 25)) : '') +
    (payment.referenceLabel ? tlv('05', clean(payment.referenceLabel, 25)) : '')
  if (additional) payload += tlv('62', additional)

  payload += '6304'
  return payload + crc16CcittFalse(payload)
}

export interface EmvField {
  id: string
  value: string
}

/** Parse a flat TLV string into fields (throws on malformed input). */
export function parseTlv(input: string): EmvField[] {
  const fields: EmvField[] = []
  let i = 0
  while (i < input.length) {
    const id = input.slice(i, i + 2)
    const len = Number(input.slice(i + 2, i + 4))
    if (!/^\d{2}$/.test(id) || !Number.isInteger(len)) throw new Error(`Bad TLV at ${i}`)
    const value = input.slice(i + 4, i + 4 + len)
    if (value.length !== len) throw new Error(`Truncated TLV field ${id}`)
    fields.push({ id, value })
    i += 4 + len
  }
  return fields
}

/** Check that the payload ends in a correct field-63 CRC. */
export function verifyCrc(payload: string): boolean {
  if (payload.length < 8 || payload.slice(-8, -4) !== '6304') return false
  return crc16CcittFalse(payload.slice(0, -4)) === payload.slice(-4).toUpperCase()
}
