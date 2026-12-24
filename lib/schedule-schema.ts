import { z } from 'zod'
import { isDate, TIME_PATTERN, toMinutes } from './schedule'

/** Input checks for the schedule API. */

const time = z.string().regex(TIME_PATTERN)
const date = z.string().refine(isDate)

const shift = z
  .object({ startTime: time, endTime: time })
  .refine((s) => s.startTime < s.endTime, { message: 'A shift must end after it starts' })

const noOverlap = (shifts: { startTime: string; endTime: string }[]) => {
  const sorted = [...shifts].sort((a, b) => a.startTime.localeCompare(b.startTime))
  return sorted.every(
    (s, i) => i === 0 || toMinutes(sorted[i - 1].endTime) <= toMinutes(s.startTime)
  )
}

export const weeklyHoursSchema = z.object({
  staffId: z.string().min(1).nullish(),
  shifts: z
    .array(z.object({ dayOfWeek: z.number().int().min(0).max(6) }).and(shift))
    .max(42)
    .refine(
      (all) => [0, 1, 2, 3, 4, 5, 6].every((d) => noOverlap(all.filter((s) => s.dayOfWeek === d))),
      { message: 'Shifts on the same day must not overlap' }
    ),
})

export const exceptionSchema = z
  .object({
    staffId: z.string().min(1).nullish(),
    startDate: date,
    endDate: date,
    kind: z.enum(['CLOSED', 'CUSTOM_HOURS']),
    hours: z
      .array(shift)
      .max(6)
      .refine(noOverlap, { message: 'Shifts on the same day must not overlap' })
      .default([]),
    reason: z.string().trim().max(190).nullish(),
  })
  .refine((e) => e.startDate <= e.endDate, {
    message: 'The end date must not be before the start date',
  })
  .refine((e) => e.kind === 'CLOSED' || e.hours.length > 0, {
    message: 'Special hours need at least one shift',
  })

export const chairSchema = z.object({
  name: z.string().trim().min(1).max(50),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  isActive: z.boolean().default(true),
})
