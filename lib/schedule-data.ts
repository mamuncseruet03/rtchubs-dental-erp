import { prisma } from './prisma'
import { translateError } from './i18n/api-messages'
import { Prisma } from './generated/prisma/client'
import {
  addDays,
  bookingInterval,
  CHAIR_COLORS,
  clinicNow,
  FREED_STATUSES,
  overlaps,
  resolveDay,
  toDateKey,
  toMinutes,
  toUTCDate,
  type ScheduleDay,
  type ScheduleRules,
  type Shift,
} from './schedule'

/**
 * Reads everything that decides the hours between two dates. `staffIds`
 * limits the doctors' part; pass [] for the clinic alone.
 */
export async function loadSchedule(
  hospitalId: string,
  from: string,
  to: string,
  staffIds?: string[]
): Promise<{ rules: ScheduleRules; timezone: string | null }> {
  const range = { startDate: { lte: toUTCDate(to) }, endDate: { gte: toUTCDate(from) } }
  const staff = staffIds ? { staffId: { in: staffIds } } : {}
  const [hospital, clinicShifts, holidays, exceptions, staffShifts, leaves] = await Promise.all([
    prisma.hospital.findUnique({
      where: { id: hospitalId },
      select: { workingHours: true, timezone: true },
    }),
    prisma.clinicShift.findMany({ where: { hospitalId } }),
    prisma.holiday.findMany({
      where: {
        hospitalId,
        OR: [{ date: { gte: toUTCDate(from), lte: toUTCDate(to) } }, { isRecurring: true }],
      },
    }),
    prisma.scheduleException.findMany({
      where: {
        hospitalId,
        ...range,
        ...(staffIds ? { OR: [{ staffId: null }, { staffId: { in: staffIds } }] } : {}),
      },
    }),
    prisma.staffShift.findMany({ where: { hospitalId, ...staff } }),
    prisma.leave.findMany({ where: { hospitalId, status: 'APPROVED', ...range, ...staff } }),
  ])

  return {
    timezone: hospital?.timezone ?? null,
    rules: {
      workingHours: hospital?.workingHours ?? null,
      clinicShifts,
      holidays: holidays.map((h) => ({
        name: h.name,
        date: toDateKey(h.date),
        isRecurring: h.isRecurring,
      })),
      exceptions: exceptions.map((e) => ({
        staffId: e.staffId,
        startDate: toDateKey(e.startDate),
        endDate: toDateKey(e.endDate),
        kind: e.kind,
        hours: (e.hours as Shift[] | null) ?? [],
        reason: e.reason,
        createdAt: e.createdAt.getTime(),
      })),
      staffShifts,
      leaves: leaves.map((l) => ({
        staffId: l.staffId,
        startDate: toDateKey(l.startDate),
        endDate: toDateKey(l.endDate),
      })),
    },
  }
}

/** A doctor's day and what is already booked in it, for the slot routes. */
export async function loadDoctorDay(hospitalId: string, doctorId: string, date: string) {
  const [{ rules, timezone }, bookings] = await Promise.all([
    loadSchedule(hospitalId, date, date, [doctorId]),
    prisma.appointment.findMany({
      where: {
        hospitalId,
        doctorId,
        scheduledDate: toUTCDate(date),
        status: { notIn: [...FREED_STATUSES] },
      },
      select: { scheduledTime: true, duration: true },
    }),
  ])
  return { day: resolveDay(rules, date, doctorId), bookings, now: clinicNow(timezone) }
}

/** The clinic's chairs. A clinic that has none yet gets five, as before. */
export async function getChairs(hospitalId: string) {
  const list = () => prisma.chair.findMany({ where: { hospitalId }, orderBy: { number: 'asc' } })
  const chairs = await list()
  if (chairs.length > 0) return chairs
  await prisma.chair.createMany({
    data: [1, 2, 3, 4, 5].map((number) => ({
      hospitalId,
      number,
      name: `Chair ${number}`,
      color: CHAIR_COLORS[(number - 1) % CHAIR_COLORS.length],
    })),
    skipDuplicates: true,
  })
  return list()
}

export interface Conflict {
  appointmentNo: string
  scheduledTime: string
  with: 'doctor' | 'chair'
}

/** Other appointments that overlap a time for the same doctor or chair. */
export async function findConflicts(options: {
  hospitalId: string
  date: Date
  time: string
  duration: number
  doctorId: string
  chairNumber?: number | null
  excludeId?: string
}): Promise<Conflict[]> {
  const { hospitalId, date, time, duration, doctorId, chairNumber, excludeId } = options
  const sameDay = await prisma.appointment.findMany({
    where: {
      hospitalId,
      scheduledDate: date,
      status: { notIn: [...FREED_STATUSES] },
      ...(excludeId ? { id: { not: excludeId } } : {}),
      OR: [{ doctorId }, ...(chairNumber ? [{ chairNumber }] : [])],
    },
    select: { appointmentNo: true, scheduledTime: true, duration: true, doctorId: true },
  })
  const wanted = { start: toMinutes(time), end: toMinutes(time) + duration }
  return (sameDay ?? [])
    .filter((a) => overlaps(wanted, bookingInterval(a)))
    .map((a) => ({
      appointmentNo: a.appointmentNo,
      scheduledTime: a.scheduledTime,
      with: a.doctorId === doctorId ? ('doctor' as const) : ('chair' as const),
    }))
}

/** The first free time of at least `duration` minutes, up to 60 days ahead. */
export async function findNextSlot(options: {
  hospitalId: string
  doctorIds: string[]
  duration: number
  from?: string
}): Promise<{ date: string; time: string; doctorId: string } | null> {
  const { hospitalId, doctorIds, duration } = options
  const zone = await prisma.hospital.findUnique({
    where: { id: hospitalId },
    select: { timezone: true },
  })
  const now = clinicNow(zone?.timezone)
  const from = options.from && options.from > now.date ? options.from : now.date
  const to = addDays(from, 60)
  const [{ rules }, bookings] = await Promise.all([
    loadSchedule(hospitalId, from, to, doctorIds),
    prisma.appointment.findMany({
      where: {
        hospitalId,
        doctorId: { in: doctorIds },
        scheduledDate: { gte: toUTCDate(from), lte: toUTCDate(to) },
        status: { notIn: [...FREED_STATUSES] },
      },
      select: { doctorId: true, scheduledDate: true, scheduledTime: true, duration: true },
    }),
  ])

  for (let date = from; date <= to; date = addDays(date, 1)) {
    let best: { time: number; doctorId: string } | null = null
    for (const doctorId of doctorIds) {
      const busy = bookings
        .filter((b) => b.doctorId === doctorId && toDateKey(b.scheduledDate) === date)
        .map(bookingInterval)
      // The next quarter hour, so a suggestion never starts in the past.
      const earliest = date === now.date ? Math.floor(now.minutes / 15) * 15 + 15 : 0
      for (const stretch of resolveDay(rules, date, doctorId).open) {
        let t = Math.max(stretch.start, earliest)
        while (t + duration <= stretch.end) {
          const wanted = { start: t, end: t + duration }
          const hit = busy.find((b) => overlaps(wanted, b))
          if (!hit) {
            if (!best || t < best.time) best = { time: t, doctorId }
            break
          }
          t = Math.ceil(hit.end / 15) * 15
        }
      }
    }
    if (best) {
      const h = String(Math.floor(best.time / 60)).padStart(2, '0')
      const m = String(best.time % 60).padStart(2, '0')
      return { date, time: `${h}:${m}`, doctorId: best.doctorId }
    }
  }
  return null
}

export const jsonOrNull = (hours: Shift[]) =>
  hours.length ? (hours as unknown as Prisma.InputJsonValue) : Prisma.DbNull

/** An admin edits every schedule, a doctor only their own (not the clinic's). */
export function canEditSchedule(
  user: { role: string; staffId?: string | null },
  staffId: string | null
): boolean {
  if (user.role === 'ADMIN') return true
  return user.role === 'DOCTOR' && !!staffId && user.staffId === staffId
}

/** Why a day has no times to book, in the requester's language. */
export async function closedReason(day: ScheduleDay): Promise<string> {
  if (day.reason === 'holiday') return `Holiday: ${day.text}`
  if (day.state === 'off') {
    return translateError('The doctor is not available on this day')
  }
  return translateError('The clinic is closed on this day')
}
