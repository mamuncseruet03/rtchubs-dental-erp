import { describe, expect, it } from 'vitest'
import { buildCalendar, clinicInstant } from '@/lib/ics'
import { whatsappNumber } from '@/lib/recalls'

describe('calendar files', () => {
  it('follow clock changes', () => {
    expect(clinicInstant('2027-01-10', '09:00', 'Europe/Berlin').toISOString()).toContain('T08:00')
    expect(clinicInstant('2027-07-10', '09:00', 'Europe/Berlin').toISOString()).toContain('T07:00')
    expect(clinicInstant('2027-01-10', '02:00', 'Asia/Dhaka').toISOString()).toContain('09T20:00')
  })

  it('escape text and keep lines to 75 bytes', () => {
    const file = buildCalendar(
      'Clinic',
      [
        {
          uid: '1',
          date: '2027-01-10',
          time: '09:00',
          duration: 30,
          summary: 'A, B; C\nBEGIN:VALARM ' + 'রোগী'.repeat(30),
          updatedAt: new Date(0),
        },
      ],
      'Asia/Dhaka'
    )
    expect(file).toContain('SUMMARY:A\\, B\\; C\\nBEGIN')
    for (const line of file.split('\r\n')) {
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75)
    }
    expect(file.replace(/\r\n /g, '')).toContain('রোগী'.repeat(30))
  })
})

describe('WhatsApp numbers', () => {
  it('get the country code', () => {
    expect(whatsappNumber('01712-345678', 'BD')).toBe('8801712345678')
    expect(whatsappNumber('+880 1712 345678', 'BD')).toBe('8801712345678')
    expect(whatsappNumber('9876543210', 'IN')).toBe('919876543210')
    expect(whatsappNumber('030 123', 'DE')).toBeNull()
  })
})
