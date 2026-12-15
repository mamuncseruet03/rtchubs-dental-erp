import { describe, it, expect } from 'vitest'
import {
  buildBanglaQrPayload,
  crc16CcittFalse,
  missingMerchantFields,
  parseTlv,
  verifyCrc,
  type BanglaQrMerchant,
} from '@/lib/bangla-qr/emv'

// Placeholder merchant details: real values come from the clinic's bank/PSP.
const MERCHANT: BanglaQrMerchant = {
  templateId: '26',
  guid: 'A000000000000000',
  merchantAccount: 'MERCHANT0001',
  mcc: '8021',
  merchantName: 'Demo Dental Clinic',
  merchantCity: 'Dhaka',
}

const fieldMap = (payload: string) =>
  Object.fromEntries(parseTlv(payload).map((f) => [f.id, f.value]))

describe('crc16CcittFalse', () => {
  it('matches the standard check value', () => {
    // CRC-16/CCITT-FALSE("123456789") = 0x29B1
    expect(crc16CcittFalse('123456789')).toBe('29B1')
  })
})

describe('buildBanglaQrPayload', () => {
  it('builds a dynamic QR that parses back into the expected fields', () => {
    const payload = buildBanglaQrPayload(MERCHANT, { amount: 1180, billNumber: 'INV-1001' })
    const fields = fieldMap(payload)

    expect(fields['00']).toBe('01')
    expect(fields['01']).toBe('12') // dynamic
    expect(fields['52']).toBe('8021')
    expect(fields['53']).toBe('050') // BDT
    expect(fields['54']).toBe('1180.00')
    expect(fields['58']).toBe('BD')
    expect(fields['59']).toBe('Demo Dental Clinic')
    expect(fields['60']).toBe('Dhaka')
    expect(fieldMap(fields['26'])).toEqual({ '00': 'A000000000000000', '01': 'MERCHANT0001' })
    expect(fieldMap(fields['62'])).toEqual({ '01': 'INV-1001' })

    // CRC is the last field and covers everything before it, including "6304".
    expect(payload.slice(-8, -4)).toBe('6304')
    expect(fields['63']).toBe(crc16CcittFalse(payload.slice(0, -4)))
    expect(verifyCrc(payload)).toBe(true)
  })

  it('builds a static QR without an amount', () => {
    const fields = fieldMap(buildBanglaQrPayload(MERCHANT))
    expect(fields['01']).toBe('11')
    expect(fields['54']).toBeUndefined()
  })

  it('puts the template under the configured ID and accepts a raw template', () => {
    const raw = '0016A0000000000000000110ACCOUNT123'
    const fields = fieldMap(
      buildBanglaQrPayload({ ...MERCHANT, templateId: '29', templateRaw: raw }, { amount: 50 })
    )
    expect(fields['26']).toBeUndefined()
    expect(fields['29']).toBe(raw)
  })

  it('trims name and city to their EMVCo limits', () => {
    const fields = fieldMap(
      buildBanglaQrPayload({
        ...MERCHANT,
        merchantName: 'A Very Long Dental Clinic Name Limited',
        merchantCity: 'Chattogram Metropolitan',
      })
    )
    expect(fields['59']).toHaveLength(25)
    expect(fields['60']).toHaveLength(15)
  })

  it('detects a tampered payload', () => {
    const payload = buildBanglaQrPayload(MERCHANT, { amount: 1180 })
    expect(verifyCrc(payload.replace('1180.00', '1.00'))).toBe(false)
  })

  it('refuses to build without the bank-supplied details', () => {
    expect(() => buildBanglaQrPayload({ ...MERCHANT, guid: '' })).toThrow(/guid/)
    expect(missingMerchantFields({})).toEqual(
      expect.arrayContaining(['templateId', 'guid', 'merchantAccount', 'mcc', 'merchantName'])
    )
    expect(missingMerchantFields({ ...MERCHANT, templateId: '25' })).toEqual(['templateId'])
  })

  it('rejects non-positive amounts', () => {
    expect(() => buildBanglaQrPayload(MERCHANT, { amount: 0 })).toThrow()
  })
})
