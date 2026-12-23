import { clinicNow, toMinutes, toUTCDate } from './schedule'

/** Calendar files (RFC 5545) for Google Calendar, Outlook and Apple Calendar. */

export interface CalendarEvent {
  uid: string
  date: string
  time: string
  duration: number
  summary: string
  description?: string
  location?: string
  tentative?: boolean
  updatedAt: Date
}

/** The instant at which the clinic's clock shows this date and time. */
export function clinicInstant(date: string, time: string, timezone: string | null): Date {
  const wanted = toUTCDate(date).getTime() + toMinutes(time) * 60_000
  let guess = wanted
  // Twice, for a guess that lands on the other side of a clock change.
  for (let i = 0; i < 2; i++) {
    const shown = clinicNow(timezone, new Date(guess))
    guess += wanted - (toUTCDate(shown.date).getTime() + shown.minutes * 60_000)
  }
  return new Date(guess)
}

const stamp = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, '')

const text = (value: string) =>
  value
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n|\r/g, '\\n')
    .replace(/([;,])/g, '\\$1')

/** Lines may hold 75 bytes; longer ones continue on the next, after a space. */
function fold(line: string): string {
  const encoder = new TextEncoder()
  const parts: string[] = []
  let current = ''
  let size = 0
  for (const char of line) {
    const bytes = encoder.encode(char).length
    if (size + bytes > 75) {
      parts.push(current)
      current = ' '
      size = 1
    }
    current += char
    size += bytes
  }
  return [...parts, current].join('\r\n')
}

export function buildCalendar(name: string, events: CalendarEvent[], timezone: string | null) {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Dental ERP//Schedule//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${text(name)}`,
  ]
  for (const e of events) {
    const start = clinicInstant(e.date, e.time, timezone)
    lines.push(
      'BEGIN:VEVENT',
      `UID:${e.uid}@dental-erp`,
      `DTSTAMP:${stamp(e.updatedAt)}`,
      `LAST-MODIFIED:${stamp(e.updatedAt)}`,
      `DTSTART:${stamp(start)}`,
      `DTEND:${stamp(new Date(start.getTime() + e.duration * 60_000))}`,
      `SUMMARY:${text(e.summary)}`,
      ...(e.description ? [`DESCRIPTION:${text(e.description)}`] : []),
      ...(e.location ? [`LOCATION:${text(e.location)}`] : []),
      `STATUS:${e.tentative ? 'TENTATIVE' : 'CONFIRMED'}`,
      'END:VEVENT'
    )
  }
  lines.push('END:VCALENDAR')
  return lines.map(fold).join('\r\n') + '\r\n'
}
