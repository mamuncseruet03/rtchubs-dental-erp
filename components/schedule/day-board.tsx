'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { CalendarClock, Armchair, CheckCheck, ChevronsRight, Sofa, XCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { formatTime } from '@/lib/appointment-utils'
import { toMinutes } from '@/lib/schedule'
import { fullName, initials, isMovable, type ScheduleAppointment, type ScheduleData } from './types'

export type BoardMove = { to: 'waiting' } | { to: 'chair'; chairNumber: number } | { to: 'done' }

interface DayBoardProps {
  data: ScheduleData
  date: string
  appointments: ScheduleAppointment[]
  doctorOf: (id: string) => { firstName: string; lastName: string; color: string } | undefined
  chairOf: (number: number | null) => string | undefined
  canEdit: boolean
  onOpen: (appointment: ScheduleAppointment) => void
  onMove: (appointment: ScheduleAppointment, move: BoardMove) => void
}

const minutesSince = (iso: string | null) =>
  iso ? Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000)) : null

/** The day by where each patient is: coming, waiting, in a chair, finished. */
export function DayBoard(props: DayBoardProps) {
  const { data, date, appointments, doctorOf, chairOf, canEdit, onOpen, onMove } = props
  const t = useTranslations('schedule')
  const tStatus = useTranslations('appointments.status')
  const [dragging, setDragging] = useState<ScheduleAppointment | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const by = (...statuses: string[]) => appointments.filter((a) => statuses.includes(a.status))
  const today = date === data.now.date

  const upcoming = by('SCHEDULED', 'CONFIRMED')
  const waiting = by('CHECKED_IN')
  const treating = by('IN_PROGRESS')
  const done = by('COMPLETED')
  const missed = by('CANCELLED', 'NO_SHOW', 'RESCHEDULED')
  const chairs = data.chairs.filter(
    (c) => c.isActive || treating.some((a) => a.chairNumber === c.number)
  )
  const seatless = treating.filter((a) => !chairs.some((c) => c.number === a.chairNumber))

  const canDrop = (target: BoardMove['to']) => {
    if (!dragging || !canEdit) return false
    if (target === 'waiting') return ['SCHEDULED', 'CONFIRMED'].includes(dragging.status)
    if (target === 'chair') return isMovable(dragging)
    return ['CHECKED_IN', 'IN_PROGRESS'].includes(dragging.status)
  }
  const dropZone = (key: string, move: BoardMove) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!canDrop(move.to)) return
      e.preventDefault()
      e.stopPropagation()
      setOver(key)
    },
    onDragLeave: () => setOver((k) => (k === key ? null : k)),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault()
      e.stopPropagation()
      setOver(null)
      if (dragging && canDrop(move.to)) onMove(dragging, move)
      setDragging(null)
    },
  })

  const next = (a: ScheduleAppointment): { label: string; move: BoardMove } | null => {
    if (a.status === 'SCHEDULED' || a.status === 'CONFIRMED')
      return { label: t('action.checkIn'), move: { to: 'waiting' } }
    if (a.status === 'IN_PROGRESS') return { label: t('action.complete'), move: { to: 'done' } }
    if (a.status === 'CHECKED_IN') {
      const busy = new Set(treating.map((x) => x.chairNumber))
      const own = chairs.find((c) => c.number === a.chairNumber && !busy.has(c.number))
      const chair = own ?? chairs.find((c) => c.isActive && !busy.has(c.number))
      return chair
        ? {
            label: t('action.startIn', { chair: chair.name }),
            move: { to: 'chair', chairNumber: chair.number },
          }
        : null
    }
    return null
  }

  const timing = (a: ScheduleAppointment): string | null => {
    if (a.status === 'CHECKED_IN') {
      const m = minutesSince(a.checkedInAt)
      return m === null ? null : t('board.waiting', { minutes: m })
    }
    if (a.status === 'IN_PROGRESS') {
      const m = minutesSince(a.startedAt)
      return m === null ? null : t('board.elapsed', { minutes: m, total: a.duration })
    }
    if (today && ['SCHEDULED', 'CONFIRMED'].includes(a.status)) {
      const m = toMinutes(a.scheduledTime) - data.now.minutes
      return m >= 0 ? t('board.startsIn', { minutes: m }) : t('board.late', { minutes: -m })
    }
    return null
  }

  const card = (a: ScheduleAppointment) => {
    const doctor = doctorOf(a.doctorId)
    const step = canEdit ? next(a) : null
    const time = timing(a)
    return (
      <div
        key={a.id}
        draggable={canEdit && isMovable(a)}
        onDragStart={(e) => {
          e.dataTransfer.effectAllowed = 'move'
          e.dataTransfer.setData('text/plain', a.id)
          setDragging(a)
        }}
        onDragEnd={() => {
          setDragging(null)
          setOver(null)
        }}
        className={cn(
          'rounded-md border border-l-4 bg-card p-3 text-sm shadow-xs',
          canEdit && isMovable(a) && 'cursor-grab'
        )}
        style={{ borderLeftColor: doctor?.color }}
      >
        <div className="flex items-start gap-2">
          <button
            type="button"
            onClick={() => onOpen(a)}
            className="min-w-0 flex-1 truncate text-left font-semibold hover:underline"
          >
            {fullName(a.patient)}
          </button>
          {doctor && (
            <span
              title={`Dr. ${fullName(doctor)}`}
              className="shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold text-white"
              style={{ background: doctor.color }}
            >
              {initials(doctor)}
            </span>
          )}
        </div>
        <p className="truncate text-xs text-muted-foreground">
          {[formatTime(a.scheduledTime), t('minutes', { minutes: a.duration }), a.chiefComplaint]
            .filter(Boolean)
            .join(' · ')}
        </p>
        <div className="mt-1 flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <span className="truncate">
            {a.status === 'IN_PROGRESS'
              ? ''
              : (chairOf(a.chairNumber) ??
                (missed.includes(a) && tStatus.has(a.status) ? tStatus(a.status) : ''))}
          </span>
          {time && <span className="shrink-0">{time}</span>}
        </div>
        {step && (
          <Button
            size="sm"
            variant="outline"
            className="mt-2 h-7 w-full text-xs"
            onClick={() => onMove(a, step.move)}
          >
            <ChevronsRight className="mr-1 h-3 w-3" />
            {step.label}
          </Button>
        )}
      </div>
    )
  }

  const column = (
    key: string,
    Icon: typeof Sofa,
    count: number,
    children: React.ReactNode,
    zone?: BoardMove
  ) => (
    <section
      key={key}
      aria-label={t(`board.${key}`)}
      data-testid={`board-${key}`}
      {...(zone ? dropZone(key, zone) : {})}
      className={cn(
        'flex w-72 shrink-0 flex-col rounded-lg border bg-muted/40 lg:w-auto lg:min-w-0 lg:flex-1',
        over === key && 'ring-2 ring-primary'
      )}
    >
      <h3 className="flex items-center gap-2 border-b bg-card px-3 py-2 text-sm font-semibold">
        <Icon className="h-4 w-4 text-primary" />
        {t(`board.${key}`)}
        <span className="ml-auto rounded-full bg-muted px-2 text-xs">{count}</span>
      </h3>
      <div className="flex min-h-40 flex-col gap-2 p-2">{children}</div>
    </section>
  )

  /** Free, busy, on a break or off, from the doctor's hours and visits. */
  const doctorState = (id: string): 'free' | 'busy' | 'break' | 'off' => {
    if (treating.some((a) => a.doctorId === id)) return 'busy'
    const open = data.doctorDays[id]?.[date]?.open ?? []
    const m = data.now.minutes
    if (open.some((i) => i.start <= m && m < i.end)) return 'free'
    return open.some((i) => i.end <= m) && open.some((i) => i.start > m) ? 'break' : 'off'
  }
  const stateColor = {
    free: 'bg-green-500',
    busy: 'bg-purple-500',
    break: 'bg-amber-500',
    off: 'bg-muted-foreground',
  }

  return (
    <div className="space-y-3">
      {today && data.doctors.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {data.doctors.map((d) => {
            const state = doctorState(d.id)
            return (
              <span
                key={d.id}
                className="flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-sm"
              >
                <span className={cn('h-2 w-2 rounded-full', stateColor[state])} />
                Dr. {fullName(d)}
                <span className="text-xs text-muted-foreground">{t(`doctorState.${state}`)}</span>
              </span>
            )
          })}
        </div>
      )}
      <div className="flex items-start gap-3 overflow-x-auto pb-2">
        {column('upcoming', CalendarClock, upcoming.length, upcoming.map(card))}
        {column('waitingRoom', Sofa, waiting.length, waiting.map(card), { to: 'waiting' })}
        {column(
          'inChair',
          Armchair,
          treating.length,
          <>
            {chairs.map((c) => {
              const here = treating.filter((a) => a.chairNumber === c.number)
              const key = `chair-${c.number}`
              return (
                <div
                  key={c.id}
                  data-testid={`board-${key}`}
                  {...dropZone(key, { to: 'chair', chairNumber: c.number })}
                  className={cn(
                    'rounded-md border bg-card/60 p-2',
                    over === key && 'ring-2 ring-primary'
                  )}
                >
                  <p className="mb-1 flex items-center gap-2 text-xs font-semibold">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: c.color }} />
                    {c.name}
                    {here.length === 0 && (
                      <span className="ml-auto font-normal text-muted-foreground">
                        {t('board.free')}
                      </span>
                    )}
                  </p>
                  <div className="space-y-2">{here.map(card)}</div>
                </div>
              )
            })}
            {seatless.map(card)}
          </>
        )}
        {column('finished', CheckCheck, done.length, done.map(card), { to: 'done' })}
        {column('missed', XCircle, missed.length, missed.map(card))}
      </div>
    </div>
  )
}
