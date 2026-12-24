'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { cn } from '@/lib/utils'
import { appointmentStatusConfig, formatTime } from '@/lib/appointment-utils'
import { bookingInterval, layoutLanes, subtract, toTime, type ScheduleDay } from '@/lib/schedule'
import { fullName, initials, isMovable, type ScheduleAppointment } from './types'

const SNAP = 15

export interface GridColumn {
  key: string
  date: string
  title: string
  subtitle?: string
  color?: string
  day: ScheduleDay
  appointments: ScheduleAppointment[]
  onTitleClick?: () => void
}

interface TimeGridProps {
  columns: GridColumn[]
  now: { date: string; minutes: number }
  /** Pixels for each quarter hour. */
  rowHeight: number
  canEdit: boolean
  doctorOf: (id: string) => { firstName: string; lastName: string; color: string } | undefined
  chairOf: (number: number | null) => string | undefined
  onCreate: (column: GridColumn, time: string, duration: number) => void
  onOpen: (appointment: ScheduleAppointment) => void
  onChange: (
    appointment: ScheduleAppointment,
    column: GridColumn,
    time: string,
    duration: number
  ) => void
}

interface Drag {
  kind: 'create' | 'move' | 'resize'
  appointment?: ScheduleAppointment
  columnKey: string
  start: number
  end: number
  /** Minutes between the top of the card and where it was picked up. */
  grip: number
  origin: { x: number; y: number }
  moved: boolean
  touch: boolean
}

/** First and last hour to show: the open hours, and any booking outside them. */
function gridBounds(columns: GridColumn[]): { from: number; to: number } {
  const spans = columns.flatMap((c) => [...c.day.open, ...c.appointments.map(bookingInterval)])
  if (spans.length === 0) return { from: 9 * 60, to: 18 * 60 }
  return {
    from: Math.floor(Math.min(...spans.map((s) => s.start)) / 60) * 60,
    to: Math.min(24 * 60, Math.ceil(Math.max(...spans.map((s) => s.end)) / 60) * 60),
  }
}

/** Days or doctors side by side against the time of day. */
export function TimeGrid(props: TimeGridProps) {
  const { columns, now, rowHeight, canEdit, doctorOf, chairOf, onCreate, onOpen, onChange } = props
  const t = useTranslations('schedule')
  const tStatus = useTranslations('appointments.status')
  const columnRefs = useRef(new Map<string, HTMLDivElement>())
  const [drag, setDrag] = useState<Drag | null>(null)
  const bounds = useMemo(() => gridBounds(columns), [columns])
  const pxPerMinute = rowHeight / SNAP
  const height = (bounds.to - bounds.from) * pxPerMinute
  const y = (minutes: number) => (minutes - bounds.from) * pxPerMinute

  useEffect(() => {
    if (!drag) return
    const cancel = (e: KeyboardEvent) => e.key === 'Escape' && setDrag(null)
    window.addEventListener('keydown', cancel)
    return () => window.removeEventListener('keydown', cancel)
  }, [drag])

  const pointAt = (clientX: number, clientY: number, fallback: string) => {
    let key = fallback
    for (const [k, el] of columnRefs.current) {
      const r = el.getBoundingClientRect()
      if (clientX >= r.left && clientX < r.right) key = k
    }
    const rect = columnRefs.current.get(key)?.getBoundingClientRect()
    return { key, minutes: bounds.from + (clientY - (rect?.top ?? 0)) / pxPerMinute }
  }

  const begin = (
    e: React.PointerEvent,
    column: GridColumn,
    kind: Drag['kind'],
    appointment?: ScheduleAppointment
  ) => {
    if (e.button !== 0 || !e.isPrimary) return
    e.stopPropagation()
    const touch = e.pointerType === 'touch'
    // A finger scrolls the page, so it only taps; a mouse or pen also drags.
    if (!touch) e.currentTarget.setPointerCapture(e.pointerId)
    const at = pointAt(e.clientX, e.clientY, column.key).minutes
    const row = Math.floor(at / SNAP) * SNAP
    const span = appointment ? bookingInterval(appointment) : { start: row, end: row + SNAP }
    setDrag({
      kind,
      appointment,
      columnKey: column.key,
      ...span,
      grip: at - span.start,
      origin: { x: e.clientX, y: e.clientY },
      moved: false,
      touch,
    })
  }

  const move = (e: React.PointerEvent) => {
    if (!drag || drag.touch || !canEdit) return
    const moved = drag.moved || Math.hypot(e.clientX - drag.origin.x, e.clientY - drag.origin.y) > 4
    if (!moved) return
    const at = pointAt(e.clientX, e.clientY, drag.columnKey)
    if (drag.kind === 'create') {
      const end = Math.min(bounds.to, Math.ceil(at.minutes / SNAP) * SNAP)
      setDrag({ ...drag, moved, end: Math.max(drag.start + SNAP, end) })
    } else if (drag.appointment && !isMovable(drag.appointment)) {
      return
    } else if (drag.kind === 'resize') {
      const end = Math.min(bounds.to, Math.round(at.minutes / SNAP) * SNAP)
      setDrag({ ...drag, moved, end: Math.max(drag.start + SNAP, end) })
    } else {
      const length = drag.end - drag.start
      const wanted = Math.round((at.minutes - drag.grip) / SNAP) * SNAP
      const start = Math.min(
        Math.max(wanted, bounds.from),
        Math.max(bounds.from, bounds.to - length)
      )
      setDrag({ ...drag, moved, columnKey: at.key, start, end: start + length })
    }
  }

  const finish = () => {
    if (!drag) return
    setDrag(null)
    const column = columns.find((c) => c.key === drag.columnKey)
    if (!column) return
    if (drag.kind === 'create') {
      if (canEdit) onCreate(column, toTime(drag.start), drag.moved ? drag.end - drag.start : 30)
      return
    }
    const a = drag.appointment!
    if (!drag.moved) return onOpen(a)
    const from = columns.find((c) => c.appointments.some((x) => x.id === a.id))
    const time = toTime(drag.start)
    const duration = drag.end - drag.start
    if (from?.key === column.key && time === a.scheduledTime && duration === a.duration) return
    onChange(a, column, time, duration)
  }

  const hours: number[] = []
  for (let m = bounds.from; m < bounds.to; m += 60) hours.push(m)
  const template = `64px repeat(${columns.length}, minmax(${columns.length > 3 ? 120 : 200}px, 1fr))`

  return (
    <div className="max-h-[calc(100vh-15rem)] min-h-96 overflow-auto rounded-lg border bg-card">
      <div style={{ minWidth: 'fit-content' }}>
        <div
          className="sticky top-0 z-30 grid border-b bg-card"
          style={{ gridTemplateColumns: template }}
        >
          <div className="sticky left-0 z-10 bg-card" />
          {columns.map((c) => {
            const today = c.date === now.date
            const label = (
              <>
                <span className="flex items-center justify-center gap-2 text-sm font-semibold">
                  {c.color && (
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ background: c.color }}
                    />
                  )}
                  <span className="truncate">{c.title}</span>
                </span>
                <span className="block truncate text-xs text-muted-foreground">
                  {c.day.state === 'open' ? c.subtitle : dayNote(t, c.day)}
                </span>
              </>
            )
            return (
              <div
                key={c.key}
                className={cn('min-w-0 border-l text-center', today && 'bg-primary/10')}
              >
                {c.onTitleClick ? (
                  <button
                    type="button"
                    onClick={c.onTitleClick}
                    className="w-full px-2 py-2 hover:bg-accent"
                  >
                    {label}
                  </button>
                ) : (
                  <div className="px-2 py-2">{label}</div>
                )}
              </div>
            )
          })}
        </div>

        <div className="relative grid" style={{ gridTemplateColumns: template, height }}>
          <div className="sticky left-0 z-20 border-r bg-card">
            {hours.map((m) => (
              <div
                key={m}
                className="absolute right-2 text-xs text-muted-foreground"
                style={{ top: y(m) + 2 }}
              >
                {formatTime(toTime(m))}
              </div>
            ))}
          </div>

          {columns.map((c) => {
            const lanes = layoutLanes(c.appointments)
            const closed = subtract([{ start: bounds.from, end: bounds.to }], c.day.open)
            const ghost = drag?.moved && drag.columnKey === c.key ? drag : null
            return (
              <div
                key={c.key}
                ref={(el) => {
                  if (el) columnRefs.current.set(c.key, el)
                  else columnRefs.current.delete(c.key)
                }}
                data-testid={`column-${c.key}`}
                className={cn('relative border-l', canEdit && 'cursor-cell')}
                style={{
                  backgroundImage:
                    'linear-gradient(to bottom, hsl(var(--border)) 1px, transparent 1px), linear-gradient(to bottom, hsl(var(--border) / 0.45) 1px, transparent 1px)',
                  backgroundSize: `100% ${rowHeight * 4}px, 100% ${rowHeight}px`,
                }}
                onPointerDown={(e) => begin(e, c, 'create')}
                onPointerMove={move}
                onPointerUp={finish}
                onPointerCancel={() => setDrag(null)}
              >
                {closed.map((i) => (
                  <div
                    key={i.start}
                    className="pointer-events-none absolute inset-x-0 bg-muted/60"
                    style={{
                      top: y(i.start),
                      height: (i.end - i.start) * pxPerMinute,
                      backgroundImage:
                        'repeating-linear-gradient(45deg, transparent 0 6px, hsl(var(--muted-foreground) / 0.12) 6px 12px)',
                    }}
                  />
                ))}

                {c.date === now.date && now.minutes >= bounds.from && now.minutes < bounds.to && (
                  <div
                    className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-red-500"
                    style={{ top: y(now.minutes) }}
                  />
                )}

                {c.appointments.map((a) => {
                  const { start, end } = bookingInterval(a)
                  const { lane, lanes: count } = lanes.get(a.id) ?? { lane: 0, lanes: 1 }
                  const doctor = doctorOf(a.doctorId)
                  const chair = chairOf(a.chairNumber)
                  const status = appointmentStatusConfig[a.status]
                  const size = Math.max((end - start) * pxPerMinute - 2, 16)
                  const movable = canEdit && isMovable(a)
                  const statusLabel = tStatus.has(a.status) ? tStatus(a.status) : a.status
                  return (
                    <div
                      key={a.id}
                      role="button"
                      tabIndex={0}
                      aria-label={`${formatTime(a.scheduledTime)} ${fullName(a.patient)}, ${statusLabel}`}
                      title={[
                        fullName(a.patient),
                        `${formatTime(a.scheduledTime)} – ${formatTime(toTime(Math.min(end, 1439)))}`,
                        doctor && `Dr. ${fullName(doctor)}`,
                        chair,
                        statusLabel,
                        a.chiefComplaint,
                      ]
                        .filter(Boolean)
                        .join('\n')}
                      className={cn(
                        'absolute z-[5] overflow-hidden rounded border-l-4 px-1.5 text-left text-xs shadow-xs select-none hover:z-[6] hover:shadow-md focus-visible:outline-2 focus-visible:outline-ring',
                        status?.bgColor ?? 'bg-muted',
                        status?.color,
                        movable ? 'cursor-grab' : 'cursor-pointer',
                        ['CANCELLED', 'NO_SHOW', 'RESCHEDULED'].includes(a.status) &&
                          'line-through opacity-60',
                        drag?.moved && drag.appointment?.id === a.id && 'opacity-40'
                      )}
                      style={{
                        top: y(start) + 1,
                        height: size,
                        left: `calc(${(lane / count) * 100}% + 2px)`,
                        width: `calc(${100 / count}% - 4px)`,
                        borderLeftColor: doctor?.color,
                      }}
                      onPointerDown={(e) => begin(e, c, 'move', a)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          onOpen(a)
                        }
                      }}
                    >
                      <span className="flex items-center gap-1 leading-4 font-semibold">
                        <span className="truncate">{fullName(a.patient)}</span>
                        {doctor && size >= 16 && (
                          <span
                            className="ml-auto shrink-0 rounded-full px-1 text-[10px] text-white"
                            style={{ background: doctor.color }}
                          >
                            {initials(doctor)}
                          </span>
                        )}
                      </span>
                      {size >= 34 && (
                        <span className="block truncate opacity-80">
                          {[formatTime(a.scheduledTime), chair].filter(Boolean).join(' · ')}
                        </span>
                      )}
                      {size >= 52 && a.chiefComplaint && (
                        <span className="block truncate opacity-80">{a.chiefComplaint}</span>
                      )}
                      {movable && (
                        <span
                          data-testid={`resize-${a.id}`}
                          className="absolute inset-x-0 bottom-0 h-1.5 cursor-ns-resize"
                          onPointerDown={(e) => begin(e, c, 'resize', a)}
                        />
                      )}
                    </div>
                  )
                })}

                {ghost && (
                  <div
                    className="pointer-events-none absolute inset-x-0.5 z-20 rounded border-2 border-dashed border-primary bg-primary/20 px-1.5 text-xs font-semibold"
                    style={{ top: y(ghost.start), height: (ghost.end - ghost.start) * pxPerMinute }}
                  >
                    {formatTime(toTime(ghost.start))} –{' '}
                    {formatTime(toTime(Math.min(ghost.end, 1439)))}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

/** Why a day is closed, or that it is. */
export function dayNote(t: (key: string) => string, day: ScheduleDay): string {
  if (day.text) return day.text
  if (day.reason) return t(`reason.${day.reason}`)
  return t(day.state === 'off' ? 'reason.off' : 'reason.closed')
}

export function openHours(day: ScheduleDay): string {
  return day.open.map((i) => `${toTime(i.start)}–${toTime(i.end)}`).join(', ')
}
