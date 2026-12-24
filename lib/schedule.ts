import { clinicHoursOn } from './working-hours'

/**
 * The schedule's rules, free of database access: which hours are open on a
 * date, for the clinic or for one doctor, and what fits in them.
 *
 * Dates are `YYYY-MM-DD` and times minutes after midnight, both on the
 * clinic's clock. The database reads live in lib/schedule-data.ts.
 *
 * What decides a day, strongest first:
 *   1. the clinic is closed: an exception, or a holiday without one
 *   2. the doctor is away: an exception, or approved leave
 *   3. the doctor's hours for that date (an exception)
 *   4. the doctor's own weekly shifts
 *   5. the clinic's hours for that date (an exception)
 *   6. the clinic's weekly hours
 * Special clinic hours (5) also limit a doctor's weekly shifts (3, 4).
 */

export interface Interval {
  start: number
  end: number
}

export interface Shift {
  startTime: string
  endTime: string
}

export interface WeeklyShift extends Shift {
  dayOfWeek: number
}

export type DayState = 'open' | 'closed' | 'off'

export interface ScheduleDay {
  state: DayState
  open: Interval[]
  /** Why there are no usual hours; `text` only for clinic-wide reasons. */
  reason?: 'holiday' | 'closed' | 'leave' | 'timeOff'
  text?: string
}

export interface ExceptionRule {
  staffId: string | null
  startDate: string
  endDate: string
  kind: 'CLOSED' | 'CUSTOM_HOURS'
  hours: Shift[]
  reason: string | null
  createdAt: number
}

export interface ScheduleRules {
  workingHours: string | null
  clinicShifts: WeeklyShift[]
  holidays: { name: string; date: string; isRecurring: boolean }[]
  exceptions: ExceptionRule[]
  staffShifts: (WeeklyShift & { staffId: string; isActive: boolean })[]
  leaves: { staffId: string; startDate: string; endDate: string }[]
}

export const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/
export const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

export function toMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number)
  return h * 60 + m
}

export function toTime(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}

/** A real calendar date written `YYYY-MM-DD` (not 2026-02-31). */
export function isDate(value: string | null | undefined): value is string {
  if (!value || !DATE_PATTERN.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function toUTCDate(date: string): Date {
  return new Date(`${date}T00:00:00Z`)
}

export function toDateKey(date: Date): string {
  return date.toISOString().slice(0, 10)
}

export function addDays(date: string, days: number): string {
  const d = toUTCDate(date)
  d.setUTCDate(d.getUTCDate() + days)
  return toDateKey(d)
}

export function dayOfWeek(date: string): number {
  return toUTCDate(date).getUTCDay()
}

export function datesBetween(from: string, to: string): string[] {
  const dates: string[] = []
  for (let d = from; d <= to; d = addDays(d, 1)) dates.push(d)
  return dates
}

/** The date and time on the clinic's clock. */
export function clinicNow(
  timezone: string | null | undefined,
  at: Date = new Date()
): { date: string; minutes: number } {
  const parts = (timeZone?: string) =>
    Object.fromEntries(
      new Intl.DateTimeFormat('en-US', {
        timeZone,
        hourCycle: 'h23',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
        .formatToParts(at)
        .map((p) => [p.type, p.value])
    )
  let p: Record<string, string>
  try {
    p = parts(timezone || undefined)
  } catch {
    p = parts()
  }
  return {
    date: `${p.year}-${p.month}-${p.day}`,
    minutes: Number(p.hour) * 60 + Number(p.minute),
  }
}

/** Valid intervals in order, overlapping or touching ones joined. */
export function normalize(intervals: Interval[]): Interval[] {
  const out: Interval[] = []
  for (const i of intervals.filter((x) => x.start < x.end).sort((a, b) => a.start - b.start)) {
    const last = out[out.length - 1]
    if (last && i.start <= last.end) last.end = Math.max(last.end, i.end)
    else out.push({ ...i })
  }
  return out
}

export function intersect(a: Interval[], b: Interval[]): Interval[] {
  return normalize(
    a.flatMap((x) =>
      b.map((y) => ({ start: Math.max(x.start, y.start), end: Math.min(x.end, y.end) }))
    )
  )
}

export function subtract(from: Interval[], cut: Interval[]): Interval[] {
  let rest = normalize(from)
  for (const c of cut) {
    rest = rest.flatMap((i) =>
      c.end <= i.start || c.start >= i.end
        ? [i]
        : [
            { start: i.start, end: c.start },
            { start: c.end, end: i.end },
          ].filter((x) => x.start < x.end)
    )
  }
  return rest
}

export function totalMinutes(intervals: Interval[]): number {
  return intervals.reduce((sum, i) => sum + i.end - i.start, 0)
}

const toIntervals = (shifts: Shift[]) =>
  normalize(shifts.map((s) => ({ start: toMinutes(s.startTime), end: toMinutes(s.endTime) })))

/** The exception that applies: the one starting latest, then the newest. */
function exceptionOn(rules: ScheduleRules, date: string, staffId: string | null) {
  return rules.exceptions
    .filter((e) => e.staffId === staffId && e.startDate <= date && date <= e.endDate)
    .sort((a, b) => b.startDate.localeCompare(a.startDate) || b.createdAt - a.createdAt)[0]
}

/** The clinic's lunch break, for clinics that haven't set separate shifts. */
function impliedLunch(rules: ScheduleRules, date: string): Interval[] {
  if (rules.clinicShifts.length > 0) return []
  const hours = clinicHoursOn(rules.workingHours, toUTCDate(date))
  // On a closed day there are no clinic hours to read, but the usual break holds.
  return [
    {
      start: toMinutes(hours?.lunchStart ?? '13:00'),
      end: toMinutes(hours?.lunchEnd ?? '14:00'),
    },
  ]
}

/** The clinic's usual hours on a weekday, ignoring holidays and exceptions. */
export function clinicWeekday(rules: ScheduleRules, date: string): Interval[] {
  if (rules.clinicShifts.length > 0) {
    return toIntervals(rules.clinicShifts.filter((s) => s.dayOfWeek === dayOfWeek(date)))
  }
  const hours = clinicHoursOn(rules.workingHours, toUTCDate(date))
  if (!hours) return []
  return subtract(
    [{ start: toMinutes(hours.start), end: toMinutes(hours.end) }],
    impliedLunch(rules, date)
  )
}

/** The clinic's own day; `custom` when an exception sets its hours. */
function clinicDay(rules: ScheduleRules, date: string): ScheduleDay & { custom?: boolean } {
  const exception = exceptionOn(rules, date, null)
  if (exception?.kind === 'CLOSED') {
    return { state: 'closed', open: [], reason: 'closed', text: exception.reason || undefined }
  }
  if (exception) {
    const open = toIntervals(exception.hours)
    return { state: open.length ? 'open' : 'closed', open, custom: true }
  }
  const holiday = rules.holidays.find(
    (h) => h.date === date || (h.isRecurring && h.date.slice(5) === date.slice(5))
  )
  if (holiday) return { state: 'closed', open: [], reason: 'holiday', text: holiday.name }
  const open = clinicWeekday(rules, date)
  return open.length ? { state: 'open', open } : { state: 'closed', open: [] }
}

/** The hours on `date`: the clinic's, or a doctor's when `staffId` is given. */
export function resolveDay(rules: ScheduleRules, date: string, staffId?: string): ScheduleDay {
  const { custom, ...clinic } = clinicDay(rules, date)
  if (!staffId) return clinic
  // Closed for a reason, not just a weekday without hours: nobody works.
  if (clinic.reason) return clinic

  const exception = exceptionOn(rules, date, staffId)
  if (exception?.kind === 'CLOSED') return { state: 'off', open: [], reason: 'timeOff' }
  const onLeave = rules.leaves.some(
    (l) => l.staffId === staffId && l.startDate <= date && date <= l.endDate
  )
  if (onLeave) return { state: 'off', open: [], reason: 'leave' }

  const own = rules.staffShifts.filter((s) => s.staffId === staffId && s.isActive)
  let open: Interval[]
  if (exception) open = toIntervals(exception.hours)
  else if (own.length > 0) {
    open = subtract(
      toIntervals(own.filter((s) => s.dayOfWeek === dayOfWeek(date))),
      impliedLunch(rules, date)
    )
  } else return clinic

  if (custom) open = intersect(open, clinic.open)
  return open.length ? { state: 'open', open } : { state: 'off', open: [] }
}

/** Whether [start, end) lies inside one open stretch. */
export function fits(open: Interval[], start: number, end: number): boolean {
  return open.some((i) => i.start <= start && end <= i.end)
}

export interface Booking {
  scheduledTime: string
  duration: number
}

export const bookingInterval = (b: Booking): Interval => {
  const start = toMinutes(b.scheduledTime)
  return { start, end: start + b.duration }
}

export const overlaps = (a: Interval, b: Interval) => a.start < b.end && a.end > b.start

/**
 * The bookable times of a day, every `step` minutes. Times in a break are
 * listed as unavailable, as the booking screens show them greyed out.
 */
export function buildSlots(options: {
  day: ScheduleDay
  bookings: Booking[]
  duration: number
  date: string
  now: { date: string; minutes: number }
  step?: number
}): { time: string; available: boolean }[] {
  const { day, bookings, duration, date, now, step = 30 } = options
  const busy = bookings.map(bookingInterval)
  const slots: { time: string; available: boolean }[] = []
  day.open.forEach((stretch, index) => {
    const nextStart = day.open[index + 1]?.start ?? stretch.end
    for (let t = stretch.start; t < stretch.end; t += step) {
      const slot = { start: t, end: t + duration }
      const past = date === now.date && t <= now.minutes
      slots.push({
        time: toTime(t),
        available: !past && slot.end <= stretch.end && !busy.some((b) => overlaps(slot, b)),
      })
    }
    for (let t = stretch.end; t < nextStart; t += step) {
      slots.push({ time: toTime(t), available: false })
    }
  })
  return slots
}

/** Side-by-side lanes for bookings that overlap: each one's lane and how many. */
export function layoutLanes<T extends Booking & { id: string }>(
  items: T[]
): Map<string, { lane: number; lanes: number }> {
  const result = new Map<string, { lane: number; lanes: number }>()
  const sorted = [...items].sort(
    (a, b) => toMinutes(a.scheduledTime) - toMinutes(b.scheduledTime) || b.duration - a.duration
  )
  let cluster: { id: string; lane: number }[] = []
  let laneEnds: number[] = []
  let clusterEnd = -1
  const close = () => {
    for (const c of cluster) result.set(c.id, { lane: c.lane, lanes: laneEnds.length })
    cluster = []
    laneEnds = []
  }
  for (const item of sorted) {
    const { start, end } = bookingInterval(item)
    if (start >= clusterEnd) close()
    let lane = laneEnds.findIndex((e) => e <= start)
    if (lane === -1) lane = laneEnds.length
    laneEnds[lane] = end
    cluster.push({ id: item.id, lane })
    clusterEnd = Math.max(clusterEnd, end)
  }
  close()
  return result
}

/** Statuses that don't take up the doctor's or the chair's time. */
export const FREED_STATUSES = ['CANCELLED', 'NO_SHOW', 'RESCHEDULED'] as const

export const CHAIR_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#14b8a6']

/**
 * Hospital.workingHours for a set of weekly shifts: each day from its first
 * start to its last end, for the screens that show one range a day.
 */
export function summarizeWeek(shifts: WeeklyShift[]): string {
  const names = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
  return JSON.stringify(
    Object.fromEntries(
      names.map((name, dow) => {
        const day = toIntervals(shifts.filter((s) => s.dayOfWeek === dow))
        return [
          name,
          day.length
            ? { open: toTime(day[0].start), close: toTime(day[day.length - 1].end) }
            : { open: null, close: null },
        ]
      })
    )
  )
}

/** Whether two Hospital.workingHours values mean the same week. */
export function sameWeek(a: string | null | undefined, b: string | null | undefined): boolean {
  const week = (value: string | null | undefined) =>
    [0, 1, 2, 3, 4, 5, 6].map((offset) => {
      const hours = clinicHoursOn(value, toUTCDate(addDays('2026-01-04', offset)))
      return hours ? `${hours.start}-${hours.end}` : 'closed'
    })
  return week(a).join() === week(b).join()
}
