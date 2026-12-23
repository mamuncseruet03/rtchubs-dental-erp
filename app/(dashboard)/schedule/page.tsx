'use client'

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import {
  BellRing,
  ChevronLeft,
  ChevronRight,
  Download,
  Plus,
  Settings2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { useClinicFormatters } from '@/components/i18n/clinic-locale-provider'
import { AppointmentDetails, type DetailAction } from '@/components/schedule/appointment-details'
import { AppointmentForm } from '@/components/schedule/appointment-form'
import { DayBoard, type BoardMove } from '@/components/schedule/day-board'
import { RecallForm } from '@/components/schedule/recall-form'
import { Insights } from '@/components/schedule/insights'
import { openHours, TimeGrid, type GridColumn } from '@/components/schedule/time-grid'
import {
  DOCTOR_COLORS,
  fullName,
  selectClass,
  type AppointmentChange,
  type Draft,
  type ScheduleAppointment,
  type ScheduleData,
  type SessionUser,
} from '@/components/schedule/types'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { useToast } from '@/hooks/use-toast'
import { useSession } from '@/lib/auth-client'
import { addDays, datesBetween, dayOfWeek, isDate, toDateKey } from '@/lib/schedule'
import { cn } from '@/lib/utils'

const VIEWS = ['week', 'day', 'board', 'insights'] as const
type View = (typeof VIEWS)[number]
const ZOOM = [18, 28, 40, 56]
const REFRESH_MS = 60_000

export default function SchedulePage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Schedule />
    </Suspense>
  )
}

function Schedule() {
  const t = useTranslations('schedule')
  const fmt = useClinicFormatters()
  const router = useRouter()
  const params = useSearchParams()
  const { toast } = useToast()
  const { data: session } = useSession()
  const role = (session?.user as SessionUser | undefined)?.role
  const canEdit = ['ADMIN', 'DOCTOR', 'RECEPTIONIST'].includes(role ?? '')
  const canSeeInsights = role === 'ADMIN' || role === 'RECEPTIONIST'

  const wantedView = params.get('view') as View
  const view: View = VIEWS.includes(wantedView) ? wantedView : 'week'
  const wantedDate = params.get('date')
  const date = isDate(wantedDate) ? wantedDate : null
  const [groupBy, setGroupBy] = useState<'doctor' | 'chair'>('doctor')
  const [doctorFilter, setDoctorFilter] = useState('')
  const [chairFilter, setChairFilter] = useState('')
  const [zoom, setZoom] = useState(1)

  const [data, setData] = useState<ScheduleData | null>(null)
  const [failed, setFailed] = useState(false)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const [editing, setEditing] = useState<ScheduleAppointment | null>(null)
  const [clash, setClash] = useState<{ message: string; retry: () => Promise<void> } | null>(null)
  const [recallFor, setRecallFor] = useState<ScheduleAppointment['patient'] | null>(null)
  const latest = useRef(0)

  const go = useCallback(
    (change: { view?: View; date?: string }) => {
      const next = new URLSearchParams(params.toString())
      if (change.view) next.set('view', change.view)
      if (change.date) next.set('date', change.date)
      router.replace(`/schedule?${next}`, { scroll: false })
    },
    [params, router]
  )

  // Seven columns don't fit a phone: start on the day there.
  useEffect(() => {
    if (!params.get('view') && window.innerWidth < 768) go({ view: 'day' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Links from a treatment plan or a recall start a booking for their patient.
  const bookFor = params.get('book')
  useEffect(() => {
    if (!bookFor || !canEdit || !data) return
    const start = async () => {
      const res = await fetch(`/api/patients/${bookFor}`).catch(() => null)
      const found = res?.ok ? (await res.json()).patient : null
      if (found) {
        setDraft({
          date: data.now.date,
          time: '',
          duration: 30,
          patient: found,
          planId: params.get('plan') ?? undefined,
          recallId: params.get('recall') ?? undefined,
        })
      } else toast({ variant: 'destructive', title: t('actionFailed') })
      const next = new URLSearchParams(params.toString())
      for (const key of ['book', 'plan', 'recall']) next.delete(key)
      router.replace(`/schedule?${next}`, { scroll: false })
    }
    start()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookFor, canEdit, !data])

  // Until the clinic's own date is known, go by this computer's.
  const shown = date ?? data?.now.date ?? toDateKey(new Date())
  const firstWeekday = fmt.locale.startsWith('de') ? 1 : 0
  const weekStart = addDays(shown, -((dayOfWeek(shown) - firstWeekday + 7) % 7))
  const from = view === 'week' ? weekStart : shown
  const to = view === 'week' ? addDays(weekStart, 6) : shown

  const load = useCallback(async () => {
    const request = ++latest.current
    try {
      const res = await fetch(`/api/schedule?from=${from}&to=${to}`)
      if (!res.ok) throw new Error()
      const body = await res.json()
      if (request !== latest.current) return
      setData(body)
      setFailed(false)
    } catch {
      if (request === latest.current) setFailed(true)
    }
  }, [from, to])

  useEffect(() => {
    if (view === 'insights') return
    load()
    const refresh = () => document.visibilityState === 'visible' && load()
    const timer = setInterval(refresh, REFRESH_MS)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [load, view])

  /** Sends one change; asks first when it would double-book someone. */
  const send = async (
    a: ScheduleAppointment,
    path: '' | '/check-in' | '/check-out',
    change: AppointmentChange & { cancellationReason?: string; allowOverlap?: boolean }
  ): Promise<void> => {
    // Anything still loading holds the state from before this change.
    latest.current++
    setData(
      (d) =>
        d && {
          ...d,
          appointments: d.appointments.map((x) => (x.id === a.id ? { ...x, ...change } : x)),
        }
    )
    try {
      const res = await fetch(`/api/appointments/${a.id}${path}`, {
        method: path ? 'POST' : 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(path ? {} : change),
      })
      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        if (body.code === 'OVERLAP') {
          setClash({
            message: body.error,
            retry: () => send(a, path, { ...change, allowOverlap: true }),
          })
        } else {
          toast({ variant: 'destructive', title: t('actionFailed'), description: body.error })
        }
      }
    } catch {
      toast({ variant: 'destructive', title: t('actionFailed') })
    }
    await load()
  }

  const onAction = async (a: ScheduleAppointment, action: DetailAction) => {
    if (action.kind === 'status') await send(a, '', { status: action.status })
    if (action.kind === 'cancel') {
      await send(a, '', {
        status: 'CANCELLED',
        cancellationReason: action.reason.trim() || undefined,
      })
    }
    if (action.kind === 'checkIn') await send(a, '/check-in', { status: 'CHECKED_IN' })
    if (action.kind === 'complete') await send(a, '/check-out', { status: 'COMPLETED' })
    if (action.kind === 'start') {
      await send(a, '', { status: 'IN_PROGRESS', chairNumber: action.chairNumber })
    }
  }

  const onBoardMove = (a: ScheduleAppointment, move: BoardMove) => {
    if (move.to === 'waiting') return onAction(a, { kind: 'checkIn' })
    if (move.to === 'done') return onAction(a, { kind: 'complete' })
    if (a.status === 'IN_PROGRESS' && a.chairNumber === move.chairNumber) return
    return onAction(a, { kind: 'start', chairNumber: move.chairNumber })
  }

  const colors = useMemo(
    () => new Map(data?.doctors.map((d, i) => [d.id, DOCTOR_COLORS[i % DOCTOR_COLORS.length]])),
    [data?.doctors]
  )
  const doctorOf = (id: string) => {
    const doctor = data?.doctors.find((d) => d.id === id)
    return doctor && { ...doctor, color: colors.get(id) ?? DOCTOR_COLORS[0] }
  }
  const chairOf = (number: number | null) => data?.chairs.find((c) => c.number === number)?.name

  const visible = (data?.appointments ?? []).filter(
    (a) =>
      (!doctorFilter || a.doctorId === doctorFilter) &&
      (!chairFilter || String(a.chairNumber ?? 'none') === chairFilter)
  )
  const day = (key: string, options: Intl.DateTimeFormatOptions) =>
    fmt.formatDate(`${key}T12:00:00Z`, {
      timeZone: 'UTC',
      day: undefined,
      month: undefined,
      year: undefined,
      ...options,
    })

  // While other dates load, the old ones stay up rather than empty columns.
  const matches = !!data && data.from === from && data.to === to
  const columns: GridColumn[] = !data
    ? []
    : view === 'week'
      ? datesBetween(data.from, data.to).map((d) => {
          const hours = (doctorFilter && data.doctorDays[doctorFilter]?.[d]) || data.clinicDays[d]
          return {
            key: d,
            date: d,
            title: day(d, { weekday: 'short', day: 'numeric', month: 'short' }),
            subtitle: t('visits', {
              count: visible.filter((a) => a.scheduledDate === d && a.status !== 'CANCELLED')
                .length,
            }),
            day: hours,
            appointments: visible.filter((a) => a.scheduledDate === d),
            onTitleClick: () => go({ view: 'day', date: d }),
          }
        })
      : groupBy === 'doctor'
        ? data.doctors
            .filter((d) => !doctorFilter || d.id === doctorFilter)
            .map((d) => {
              const hours = data.doctorDays[d.id][data.from]
              return {
                key: d.id,
                date: data.from,
                title: `Dr. ${fullName(d)}`,
                subtitle: openHours(hours),
                color: colors.get(d.id),
                day: hours,
                appointments: visible.filter((a) => a.doctorId === d.id),
              }
            })
        : [
            ...data.chairs.filter(
              (c) => c.isActive || visible.some((a) => a.chairNumber === c.number)
            ),
            { number: null, name: t('noChair'), color: undefined },
          ]
            .filter((c) => !chairFilter || String(c.number ?? 'none') === chairFilter)
            .map((c) => ({
              key: String(c.number ?? 'none'),
              date: data.from,
              title: c.name,
              color: c.color,
              day: data.clinicDays[data.from],
              appointments: visible.filter((a) => (a.chairNumber ?? null) === c.number),
            }))

  const chairKey = (key: string) => (key === 'none' ? null : Number(key))
  const place = (column: GridColumn) => {
    if (view === 'week') return { scheduledDate: column.date }
    return groupBy === 'doctor' ? { doctorId: column.key } : { chairNumber: chairKey(column.key) }
  }

  const step = view === 'week' ? 7 : 1
  const heading =
    view === 'week'
      ? `${day(from, { day: 'numeric', month: 'short' })} – ${day(to, { day: 'numeric', month: 'short', year: 'numeric' })}`
      : day(shown, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  const opened = data?.appointments.find((a) => a.id === openId)

  const exported = new URLSearchParams({ from, to })
  if (doctorFilter) exported.set('doctorId', doctorFilter)
  if (chairFilter) exported.set('chair', chairFilter)
  const exportUrl = `/api/schedule/export?${exported}`

  const newDraft = (): Draft => ({
    date: data && shown > data.now.date ? shown : (data?.now.date ?? shown),
    time: '',
    duration: 30,
    doctorId: doctorFilter || undefined,
    chairNumber: Number(chairFilter) || null,
  })

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{t('title')}</h1>
          <p className="text-muted-foreground">{t('subtitle')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {view !== 'insights' && (
            <Button variant="outline" asChild>
              <a href={exportUrl} download>
                <Download className="mr-2 h-4 w-4" />
                {t('export')}
              </a>
            </Button>
          )}
          <Button variant="outline" asChild>
            <Link href="/schedule/recalls">
              <BellRing className="mr-2 h-4 w-4" />
              {t('recalls.title')}
            </Link>
          </Button>
          {(role === 'ADMIN' || role === 'DOCTOR') && (
            <Button variant="outline" asChild>
              <Link href="/schedule/settings">
                <Settings2 className="mr-2 h-4 w-4" />
                {t('hoursAndChairs')}
              </Link>
            </Button>
          )}
          {canEdit && view !== 'insights' && (
            <Button onClick={() => setDraft(newDraft())} disabled={!data}>
              <Plus className="mr-2 h-4 w-4" />
              {t('new')}
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-md border p-0.5" role="group" aria-label={t('viewLabel')}>
          {VIEWS.filter((v) => v !== 'insights' || canSeeInsights).map((v) => (
            <Button
              key={v}
              size="sm"
              variant={view === v ? 'default' : 'ghost'}
              aria-pressed={view === v}
              onClick={() => go({ view: v })}
            >
              {t(`view.${v}`)}
            </Button>
          ))}
        </div>

        {view !== 'insights' && (
          <>
            <div className="flex items-center gap-1">
              <Button
                size="icon"
                variant="outline"
                aria-label={t('previous')}
                onClick={() => go({ date: addDays(shown, -step) })}
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Button
                variant="outline"
                onClick={() => go({ date: data?.now.date ?? toDateKey(new Date()) })}
              >
                {t('today')}
              </Button>
              <Button
                size="icon"
                variant="outline"
                aria-label={t('next')}
                onClick={() => go({ date: addDays(shown, step) })}
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
              <Input
                type="date"
                aria-label={t('goToDate')}
                className="w-40"
                value={shown}
                onChange={(e) => isDate(e.target.value) && go({ date: e.target.value })}
              />
            </div>
            <h2 className="text-lg font-semibold" aria-live="polite">
              {heading}
            </h2>

            <div className="flex flex-wrap items-center gap-2 lg:ml-auto">
              {view === 'day' && (
                <select
                  aria-label={t('groupLabel')}
                  className={cn(selectClass, 'w-auto')}
                  value={groupBy}
                  onChange={(e) => setGroupBy(e.target.value as 'doctor' | 'chair')}
                >
                  <option value="doctor">{t('groupBy.doctor')}</option>
                  <option value="chair">{t('groupBy.chair')}</option>
                </select>
              )}
              <select
                aria-label={t('form.doctor')}
                className={cn(selectClass, 'w-auto')}
                value={doctorFilter}
                onChange={(e) => setDoctorFilter(e.target.value)}
              >
                <option value="">{t('allDoctors')}</option>
                {data?.doctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    Dr. {fullName(d)}
                  </option>
                ))}
              </select>
              <select
                aria-label={t('form.chair')}
                className={cn(selectClass, 'w-auto')}
                value={chairFilter}
                onChange={(e) => setChairFilter(e.target.value)}
              >
                <option value="">{t('allChairs')}</option>
                {data?.chairs
                  .filter((c) => c.isActive)
                  .map((c) => (
                    <option key={c.id} value={c.number}>
                      {c.name}
                    </option>
                  ))}
                <option value="none">{t('noChair')}</option>
              </select>
              {view !== 'board' && (
                <>
                  <Button
                    size="icon"
                    variant="outline"
                    aria-label={t('zoomOut')}
                    disabled={zoom === 0}
                    onClick={() => setZoom(zoom - 1)}
                  >
                    <ZoomOut className="h-4 w-4" />
                  </Button>
                  <Button
                    size="icon"
                    variant="outline"
                    aria-label={t('zoomIn')}
                    disabled={zoom === ZOOM.length - 1}
                    onClick={() => setZoom(zoom + 1)}
                  >
                    <ZoomIn className="h-4 w-4" />
                  </Button>
                </>
              )}
            </div>
          </>
        )}
      </div>

      {view === 'insights' ? (
        canSeeInsights && <Insights />
      ) : (
        <>
          {failed && (
            <div
              role="alert"
              className="flex items-center justify-between rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-700"
            >
              {t('loadFailed')}
              <Button size="sm" variant="outline" onClick={load}>
                {t('retry')}
              </Button>
            </div>
          )}
          {!data ? (
            !failed && <Skeleton className="h-96 w-full" />
          ) : (
            <div className={matches ? '' : 'pointer-events-none opacity-50'} aria-busy={!matches}>
              {view === 'board' ? (
                <DayBoard
                  data={data}
                  date={data.from}
                  appointments={visible.filter((a) => a.scheduledDate === data.from)}
                  doctorOf={doctorOf}
                  chairOf={chairOf}
                  canEdit={canEdit}
                  onOpen={(a) => setOpenId(a.id)}
                  onMove={onBoardMove}
                />
              ) : columns.length === 0 ? (
                <p className="rounded-lg border p-8 text-center text-muted-foreground">
                  {t('noDoctors')}
                </p>
              ) : (
                <TimeGrid
                  columns={columns}
                  now={data.now}
                  rowHeight={ZOOM[zoom]}
                  canEdit={canEdit}
                  doctorOf={doctorOf}
                  chairOf={chairOf}
                  onOpen={(a) => setOpenId(a.id)}
                  onCreate={(column, time, duration) =>
                    setDraft({
                      date: column.date,
                      time,
                      duration,
                      doctorId:
                        view === 'day' && groupBy === 'doctor'
                          ? column.key
                          : doctorFilter || undefined,
                      chairNumber:
                        view === 'day' && groupBy === 'chair'
                          ? chairKey(column.key)
                          : Number(chairFilter) || null,
                    })
                  }
                  onChange={(a, column, time, duration) =>
                    send(a, '', { ...place(column), scheduledTime: time, duration })
                  }
                />
              )}
            </div>
          )}
          {canEdit && view !== 'board' && (
            <p className="hidden text-xs text-muted-foreground md:block">{t('dragHint')}</p>
          )}
        </>
      )}

      {data && (draft || editing) && (
        <AppointmentForm
          data={data}
          draft={draft ?? undefined}
          appointment={editing ?? undefined}
          onClose={() => {
            setDraft(null)
            setEditing(null)
          }}
          onSaved={(savedOn) => {
            setDraft(null)
            setEditing(null)
            toast({ title: t('saved') })
            if (savedOn < from || savedOn > to) go({ date: savedOn })
            else load()
          }}
        />
      )}
      {data && opened && !editing && (
        <AppointmentDetails
          key={opened.id}
          data={data}
          appointment={opened}
          canEdit={canEdit}
          onClose={() => setOpenId(null)}
          onEdit={() => {
            setEditing(opened)
            setOpenId(null)
          }}
          onRecall={() => {
            setRecallFor(opened.patient)
            setOpenId(null)
          }}
          onChanged={load}
          onAction={(action) => onAction(opened, action)}
        />
      )}
      {data && recallFor && (
        <RecallForm
          today={data.now.date}
          patient={recallFor}
          onClose={() => setRecallFor(null)}
          onSaved={() => {
            setRecallFor(null)
            toast({ title: t('recalls.saved') })
          }}
        />
      )}
      <ConfirmDialog
        open={!!clash}
        onOpenChange={(open) => !open && setClash(null)}
        title={t('overlapTitle')}
        description={t('overlapDesc', { message: clash?.message ?? '' })}
        confirmLabel={t('bookAnyway')}
        cancelLabel={t('action.keep')}
        onConfirm={async () => {
          await clash?.retry()
          setClash(null)
        }}
      />
    </div>
  )
}
