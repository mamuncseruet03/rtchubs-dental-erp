import { describe, expect, it } from 'vitest'
import {
  addDays,
  buildSlots,
  clinicNow,
  fits,
  intersect,
  layoutLanes,
  normalize,
  resolveDay,
  sameWeek,
  subtract,
  summarizeWeek,
  type ExceptionRule,
  type ScheduleRules,
} from '@/lib/schedule'

// 2026-03-16 is a Monday.
const MONDAY = '2026-03-16'
const SUNDAY = '2026-03-15'
const at = (start: number, end: number) => ({ start: start * 60, end: end * 60 })

const rules = (change: Partial<ScheduleRules> = {}): ScheduleRules => ({
  workingHours: null,
  clinicShifts: [
    { dayOfWeek: 1, startTime: '09:00', endTime: '13:00' },
    { dayOfWeek: 1, startTime: '14:00', endTime: '18:00' },
  ],
  holidays: [],
  exceptions: [],
  staffShifts: [],
  leaves: [],
  ...change,
})
const exception = (change: Partial<ExceptionRule>): ExceptionRule => ({
  staffId: null,
  startDate: MONDAY,
  endDate: MONDAY,
  kind: 'CLOSED',
  hours: [],
  reason: null,
  createdAt: 0,
  ...change,
})

describe('intervals', () => {
  it('merges, intersects and subtracts', () => {
    expect(normalize([at(10, 12), at(9, 10), at(14, 15)])).toEqual([at(9, 12), at(14, 15)])
    expect(intersect([at(9, 12)], [at(8, 10), at(11, 14)])).toEqual([at(9, 10), at(11, 12)])
    expect(subtract([at(9, 18)], [at(13, 14)])).toEqual([at(9, 13), at(14, 18)])
    expect(fits([at(9, 13)], 12 * 60, 13 * 60)).toBe(true)
    expect(fits([at(9, 13), at(14, 18)], 12 * 60, 15 * 60)).toBe(false)
  })
})

describe('resolveDay', () => {
  it('gives the clinic’s shifts, and closed on a day without any', () => {
    expect(resolveDay(rules(), MONDAY)).toEqual({ state: 'open', open: [at(9, 13), at(14, 18)] })
    expect(resolveDay(rules(), SUNDAY).state).toBe('closed')
  })

  it('lets a doctor follow the clinic until they have hours of their own', () => {
    expect(resolveDay(rules(), MONDAY, 'd1').open).toEqual([at(9, 13), at(14, 18)])
    const own = rules({
      staffShifts: [
        { staffId: 'd1', dayOfWeek: 1, startTime: '10:00', endTime: '12:00', isActive: true },
      ],
    })
    expect(resolveDay(own, MONDAY, 'd1').open).toEqual([at(10, 12)])
    expect(resolveDay(own, addDays(MONDAY, 1), 'd1').state).toBe('off')
  })

  it('closes for a holiday, each year when it recurs', () => {
    const holiday = { name: 'Independence Day', date: '2020-03-16' }
    const day = (isRecurring: boolean) =>
      resolveDay(rules({ holidays: [{ ...holiday, isRecurring }] }), MONDAY, 'd1')
    expect(day(true)).toMatchObject({ state: 'closed', reason: 'holiday', text: holiday.name })
    expect(day(false).state).toBe('open')
  })

  it('puts a clinic closure before a doctor’s special hours', () => {
    const hours = [{ startTime: '09:00', endTime: '10:00' }]
    const r = rules({
      exceptions: [
        exception({ reason: 'Painting' }),
        exception({ staffId: 'd1', kind: 'CUSTOM_HOURS', hours }),
      ],
    })
    expect(resolveDay(r, MONDAY, 'd1')).toMatchObject({ state: 'closed', text: 'Painting' })
  })

  it('keeps doctors inside the clinic’s special hours, and can open a holiday', () => {
    const r = rules({
      holidays: [{ name: 'Eid', date: MONDAY, isRecurring: false }],
      exceptions: [
        exception({ kind: 'CUSTOM_HOURS', hours: [{ startTime: '11:00', endTime: '15:00' }] }),
      ],
      staffShifts: [
        { staffId: 'd1', dayOfWeek: 1, startTime: '09:00', endTime: '12:00', isActive: true },
      ],
    })
    expect(resolveDay(r, MONDAY).open).toEqual([at(11, 15)])
    expect(resolveDay(r, MONDAY, 'd1').open).toEqual([at(11, 12)])
  })

  it('marks time off and approved leave, for that doctor only', () => {
    const off = rules({ exceptions: [exception({ staffId: 'd1', reason: 'private' })] })
    expect(resolveDay(off, MONDAY, 'd1')).toEqual({ state: 'off', open: [], reason: 'timeOff' })
    expect(resolveDay(off, MONDAY, 'd2').state).toBe('open')
    const leave = rules({ leaves: [{ staffId: 'd1', startDate: SUNDAY, endDate: MONDAY }] })
    expect(resolveDay(leave, MONDAY, 'd1').reason).toBe('leave')
  })
})

describe('buildSlots', () => {
  const day = resolveDay(rules(), MONDAY)
  const slots = (now: { date: string; minutes: number }, duration = 30) =>
    new Map(
      buildSlots({
        day,
        bookings: [{ scheduledTime: '10:15', duration: 30 }],
        duration,
        date: MONDAY,
        now,
      }).map((s) => [s.time, s.available])
    )

  it('blocks what overlaps a booking, a break or closing time', () => {
    const s = slots({ date: SUNDAY, minutes: 0 }, 60)
    expect(s.get('09:00')).toBe(true)
    expect(s.get('09:30')).toBe(false)
    expect(s.get('10:30')).toBe(false)
    expect(s.get('11:00')).toBe(true)
    expect(s.get('12:30')).toBe(false)
    expect(s.get('13:00')).toBe(false)
    expect(s.get('17:30')).toBe(false)
  })

  it('blocks times that have passed today', () => {
    const s = slots({ date: MONDAY, minutes: 15 * 60 })
    expect(s.get('15:00')).toBe(false)
    expect(s.get('15:30')).toBe(true)
  })
})

describe('layoutLanes', () => {
  it('splits only the bookings that overlap', () => {
    const lanes = layoutLanes([
      { id: 'a', scheduledTime: '09:00', duration: 60 },
      { id: 'b', scheduledTime: '09:30', duration: 30 },
      { id: 'c', scheduledTime: '10:00', duration: 30 },
    ])
    expect(lanes.get('a')).toEqual({ lane: 0, lanes: 2 })
    expect(lanes.get('b')).toEqual({ lane: 1, lanes: 2 })
    expect(lanes.get('c')).toEqual({ lane: 0, lanes: 1 })
  })
})

describe('clinicNow', () => {
  it('uses the clinic’s time zone, and the date there', () => {
    const now = new Date('2026-03-15T19:30:00Z')
    expect(clinicNow('Asia/Dhaka', now)).toEqual({ date: MONDAY, minutes: 90 })
    expect(clinicNow('America/New_York', now).date).toBe(SUNDAY)
  })
})

describe('summarizeWeek', () => {
  it('keeps the older one-range-a-day setting in step', () => {
    const week = summarizeWeek(rules().clinicShifts)
    expect(JSON.parse(week).monday).toMatchObject({ open: '09:00', close: '18:00' })
    expect(sameWeek(week, week)).toBe(true)
    expect(sameWeek(week, summarizeWeek([]))).toBe(false)
  })
})
