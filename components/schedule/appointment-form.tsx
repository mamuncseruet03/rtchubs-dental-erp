'use client'

import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { AlertTriangle, Loader2, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { formatTime } from '@/lib/appointment-utils'
import {
  fullName,
  planItemLabel,
  selectClass,
  type Draft,
  type OpenPlanItem,
  type ScheduleAppointment,
  type ScheduleData,
} from './types'

type Patient = ScheduleAppointment['patient']

const TYPES = ['CONSULTATION', 'PROCEDURE', 'FOLLOW_UP', 'EMERGENCY', 'CHECK_UP']
const PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'URGENT']
const DURATIONS = [15, 30, 45, 60, 90, 120]

interface AppointmentFormProps {
  data: ScheduleData
  /** What to start from: free time that was clicked, or a visit to edit. */
  draft?: Draft
  appointment?: ScheduleAppointment
  onClose: () => void
  onSaved: (date: string) => void
}

/** Books an appointment, or edits one, without leaving the schedule. */
export function AppointmentForm({
  data,
  draft,
  appointment,
  onClose,
  onSaved,
}: AppointmentFormProps) {
  const t = useTranslations('schedule.form')
  const tType = useTranslations('appointments.type')
  const tPriority = useTranslations('appointments.priority')
  const [patient, setPatient] = useState<Patient | null>(
    appointment?.patient ?? draft?.patient ?? null
  )
  const [search, setSearch] = useState('')
  const [results, setResults] = useState<Patient[] | null>(null)
  const [form, setForm] = useState({
    doctorId:
      appointment?.doctorId ??
      draft?.doctorId ??
      (data.doctors.length === 1 ? data.doctors[0].id : ''),
    date: appointment?.scheduledDate ?? draft?.date ?? data.now.date,
    time: appointment?.scheduledTime ?? draft?.time ?? '',
    duration: appointment?.duration ?? draft?.duration ?? 30,
    chair: String(appointment?.chairNumber ?? draft?.chairNumber ?? ''),
    type: appointment?.appointmentType ?? (draft?.recallId ? 'CHECK_UP' : 'CONSULTATION'),
    priority: appointment?.priority ?? 'NORMAL',
    complaint: appointment?.chiefComplaint ?? '',
    notes: appointment?.notes ?? '',
  })
  const [slots, setSlots] = useState<{ time: string; available: boolean }[] | null>(null)
  const [closed, setClosed] = useState('')
  const [error, setError] = useState('')
  const [overlap, setOverlap] = useState(false)
  const [saving, setSaving] = useState(false)
  const [finding, setFinding] = useState(false)
  const [planItems, setPlanItems] = useState<OpenPlanItem[] | null>(null)
  const [chosen, setChosen] = useState<string[]>([])

  const set = (change: Partial<typeof form>) => {
    setForm((f) => ({ ...f, ...change }))
    setError('')
    setOverlap(false)
  }

  useEffect(() => {
    if (patient) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/patients?limit=6&search=${encodeURIComponent(search)}`, {
          signal: controller.signal,
        })
        if (res.ok) setResults((await res.json()).patients)
      } catch {
        // Typed on: the next search replaces this one.
      }
    }, 250)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [search, patient])

  /** Ticks procedures, and sets the visit's length and type to suit them. */
  const choose = (ids: string[], items: OpenPlanItem[]) => {
    setChosen(ids)
    const minutes = items
      .filter((i) => ids.includes(i.id))
      .reduce((sum, i) => sum + i.procedure.defaultDuration, 0)
    set({
      ...(minutes > 0 ? { duration: Math.min(minutes, 480) } : {}),
      ...(ids.length > 0 ? { type: 'PROCEDURE' } : {}),
    })
  }

  const patientId = patient?.id
  useEffect(() => {
    if (!patientId) return
    const controller = new AbortController()
    const load = async () => {
      try {
        const query = new URLSearchParams({ patientId })
        if (appointment) query.set('appointmentId', appointment.id)
        const res = await fetch(`/api/schedule/plan-items?${query}`, { signal: controller.signal })
        if (!res.ok) return
        const items: OpenPlanItem[] = (await res.json()).items
        setPlanItems(items)
        if (appointment) {
          setChosen(items.filter((i) => i.appointmentId === appointment.id).map((i) => i.id))
        } else if (draft?.planId) {
          choose(
            items.filter((i) => i.treatmentPlan.id === draft.planId).map((i) => i.id),
            items
          )
        }
      } catch {
        // Booking works without them.
      }
    }
    load()
    return () => controller.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [patientId])

  const { doctorId, date, duration } = form
  useEffect(() => {
    if (!doctorId || !date) return
    const controller = new AbortController()
    const load = async () => {
      try {
        const res = await fetch(
          `/api/appointments/slots?doctorId=${doctorId}&date=${date}&duration=${duration}`,
          { signal: controller.signal }
        )
        const body = res.ok ? await res.json() : null
        setSlots(body?.slots ?? null)
        setClosed(body && !body.available ? body.reason : '')
      } catch {
        // Changed again: the next request replaces this one.
      }
    }
    load()
    return () => controller.abort()
  }, [doctorId, date, duration])

  const findNext = async () => {
    setFinding(true)
    setError('')
    try {
      const params = new URLSearchParams({ duration: String(form.duration), from: form.date })
      if (form.doctorId) params.set('doctorId', form.doctorId)
      const res = await fetch(`/api/schedule/next-slot?${params}`)
      const body = await res.json()
      if (!res.ok) throw new Error(body.error)
      if (body.slot) set({ ...body.slot })
      else setError(t('noneFree'))
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : t('saveFailed'))
    } finally {
      setFinding(false)
    }
  }

  const save = async (allowOverlap: boolean) => {
    if (!patient) return setError(t('needPatient'))
    if (!form.doctorId || !form.date || !form.time) return setError(t('needTime'))
    setSaving(true)
    setError('')
    try {
      const res = await fetch(
        appointment ? `/api/appointments/${appointment.id}` : '/api/appointments',
        {
          method: appointment ? 'PUT' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...(appointment ? {} : { patientId: patient.id, recallId: draft?.recallId }),
            // Left alone when they could not be loaded.
            ...(planItems ? { planItemIds: chosen } : {}),
            doctorId: form.doctorId,
            scheduledDate: form.date,
            scheduledTime: form.time,
            duration: form.duration,
            chairNumber: form.chair ? Number(form.chair) : null,
            appointmentType: form.type,
            priority: form.priority,
            chiefComplaint: form.complaint || null,
            notes: form.notes || null,
            allowOverlap,
          }),
        }
      )
      const body = await res.json().catch(() => ({}))
      if (!res.ok) {
        setOverlap(body.code === 'OVERLAP')
        throw new Error(body.error || t('saveFailed'))
      }
      onSaved(form.date)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('saveFailed'))
    } finally {
      setSaving(false)
    }
  }

  const outside = !!form.time && !!slots && slots.length > 0 && !isWithin(slots, form.time)
  const chairs = data.chairs.filter((c) => c.isActive || String(c.number) === form.chair)
  const durations = [...new Set([...DURATIONS, form.duration])].sort((a, b) => a - b)

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t(appointment ? 'editTitle' : 'newTitle')}</DialogTitle>
          <DialogDescription>{t(appointment ? 'editDesc' : 'newDesc')}</DialogDescription>
        </DialogHeader>

        <form
          id="schedule-appointment"
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            save(false)
          }}
        >
          {patient ? (
            <div className="flex items-center justify-between rounded-md border p-3">
              <div>
                <p className="font-medium">{fullName(patient)}</p>
                <p className="text-sm text-muted-foreground">
                  {patient.patientId} · {patient.phone}
                </p>
              </div>
              {!appointment && !draft?.recallId && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setPatient(null)
                    setPlanItems(null)
                    setChosen([])
                  }}
                >
                  {t('change')}
                </Button>
              )}
            </div>
          ) : (
            <div>
              <Label htmlFor="schedule-patient">{t('patient')}</Label>
              <div className="relative">
                <Search className="absolute top-3 left-3 h-4 w-4 text-muted-foreground" />
                <Input
                  id="schedule-patient"
                  autoFocus
                  autoComplete="off"
                  className="pl-9"
                  placeholder={t('searchPatient')}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              {results && (
                <ul className="mt-1 max-h-44 overflow-y-auto rounded-md border">
                  {results.length === 0 && (
                    <li className="p-3 text-sm text-muted-foreground">
                      {t('noPatients')}{' '}
                      <a href="/patients/new" className="text-primary underline">
                        {t('addPatient')}
                      </a>
                    </li>
                  )}
                  {results.map((p) => (
                    <li key={p.id}>
                      <button
                        type="button"
                        onClick={() => setPatient(p)}
                        className="w-full px-3 py-2 text-left text-sm hover:bg-accent"
                      >
                        <span className="font-medium">{fullName(p)}</span>{' '}
                        <span className="text-muted-foreground">
                          {p.patientId} · {p.phone}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {planItems && planItems.length > 0 && (
            <fieldset className="rounded-md border p-3">
              <legend className="px-1 text-sm font-medium">{t('planned')}</legend>
              <div className="max-h-40 space-y-1 overflow-y-auto">
                {planItems.map((item) => (
                  <label key={item.id} className="flex items-start gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={chosen.includes(item.id)}
                      // Work that was done stays with its visit.
                      disabled={item.status === 'COMPLETED'}
                      onChange={(e) =>
                        choose(
                          e.target.checked
                            ? [...chosen, item.id]
                            : chosen.filter((id) => id !== item.id),
                          planItems
                        )
                      }
                    />
                    <span>
                      {planItemLabel(item)}{' '}
                      <span className="text-muted-foreground">
                        {item.treatmentPlan.title} ·{' '}
                        {t('minutes', { minutes: item.procedure.defaultDuration })}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="schedule-doctor">{t('doctor')}</Label>
              <select
                id="schedule-doctor"
                className={selectClass}
                value={form.doctorId}
                onChange={(e) => set({ doctorId: e.target.value })}
              >
                <option value="">{t('selectDoctor')}</option>
                {data.doctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    Dr. {fullName(d)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label htmlFor="schedule-chair">{t('chair')}</Label>
              <select
                id="schedule-chair"
                className={selectClass}
                value={form.chair}
                onChange={(e) => set({ chair: e.target.value })}
              >
                <option value="">{t('noChair')}</option>
                {chairs.map((c) => (
                  <option key={c.id} value={c.number}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <Label htmlFor="schedule-date">{t('date')}</Label>
              <Input
                id="schedule-date"
                type="date"
                min={appointment ? undefined : data.now.date}
                value={form.date}
                onChange={(e) => set({ date: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="schedule-time">{t('time')}</Label>
              <Input
                id="schedule-time"
                type="time"
                value={form.time}
                onChange={(e) => set({ time: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="schedule-duration">{t('duration')}</Label>
              <select
                id="schedule-duration"
                className={selectClass}
                value={form.duration}
                onChange={(e) => set({ duration: Number(e.target.value) })}
              >
                {durations.map((d) => (
                  <option key={d} value={d}>
                    {t('minutes', { minutes: d })}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <span className="text-sm text-muted-foreground">
                {form.doctorId ? t('freeTimes') : t('pickDoctor')}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={findNext}
                disabled={finding}
              >
                {finding && <Loader2 className="mr-2 h-3 w-3 animate-spin" />}
                {t('nextFree')}
              </Button>
            </div>
            {form.doctorId && slots && slots.length > 0 && (
              <div className="flex max-h-24 flex-wrap gap-1 overflow-y-auto">
                {slots
                  .filter((s) => s.available)
                  .map((s) => (
                    <Button
                      key={s.time}
                      type="button"
                      size="sm"
                      className="h-7 px-2 text-xs"
                      variant={form.time === s.time ? 'default' : 'outline'}
                      onClick={() => set({ time: s.time })}
                    >
                      {formatTime(s.time)}
                    </Button>
                  ))}
              </div>
            )}
            {(closed || outside) && (
              <p className="mt-2 flex items-center gap-2 text-sm text-amber-700 dark:text-amber-400">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                {closed || t('outsideHours')}
              </p>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="schedule-type">{t('type')}</Label>
              <select
                id="schedule-type"
                className={selectClass}
                value={form.type}
                onChange={(e) => set({ type: e.target.value })}
              >
                {TYPES.map((v) => (
                  <option key={v} value={v}>
                    {tType(v)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label htmlFor="schedule-priority">{t('priority')}</Label>
              <select
                id="schedule-priority"
                className={selectClass}
                value={form.priority}
                onChange={(e) => set({ priority: e.target.value })}
              >
                {PRIORITIES.map((v) => (
                  <option key={v} value={v}>
                    {tPriority(v)}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <Label htmlFor="schedule-complaint">{t('complaint')}</Label>
            <Input
              id="schedule-complaint"
              value={form.complaint}
              onChange={(e) => set({ complaint: e.target.value })}
            />
          </div>
          <div>
            <Label htmlFor="schedule-notes">{t('notes')}</Label>
            <Textarea
              id="schedule-notes"
              rows={2}
              value={form.notes}
              onChange={(e) => set({ notes: e.target.value })}
            />
          </div>
        </form>

        {error && (
          <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-700">
            {error}
          </p>
        )}
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            {t('cancel')}
          </Button>
          {overlap && (
            <Button
              type="button"
              variant="destructive"
              disabled={saving}
              onClick={() => save(true)}
            >
              {t('saveAnyway')}
            </Button>
          )}
          <Button type="submit" form="schedule-appointment" disabled={saving}>
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {t(appointment ? 'save' : 'book')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Whether a time falls in the day's hours (its breaks aside). */
function isWithin(slots: { time: string }[], time: string): boolean {
  return time >= slots[0].time && time <= slots[slots.length - 1].time
}
