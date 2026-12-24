'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { BellPlus, CalendarPlus, Loader2, Phone, QrCode } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useClinicFormatters } from '@/components/i18n/clinic-locale-provider'
import { appointmentStatusConfig, formatTime } from '@/lib/appointment-utils'
import { bookingInterval, toTime } from '@/lib/schedule'
import { cn } from '@/lib/utils'
import {
  fullName,
  isMovable,
  planItemLabel,
  selectClass,
  type ScheduleAppointment,
  type ScheduleData,
} from './types'

export type DetailAction =
  | { kind: 'status'; status: 'CONFIRMED' | 'NO_SHOW' }
  | { kind: 'cancel'; reason: string }
  | { kind: 'checkIn' }
  | { kind: 'start'; chairNumber: number }
  | { kind: 'complete' }

interface AppointmentDetailsProps {
  data: ScheduleData
  appointment: ScheduleAppointment
  canEdit: boolean
  onClose: () => void
  onEdit: () => void
  onRecall: () => void
  /** Something changed that isn't the visit itself. */
  onChanged: () => void
  /** Resolves once done; the caller reports what went wrong. */
  onAction: (action: DetailAction) => Promise<void>
}

/** A visit's details and what can be done with it next. */
export function AppointmentDetails(props: AppointmentDetailsProps) {
  const { data, appointment: a, canEdit, onClose, onEdit, onRecall, onChanged, onAction } = props
  const t = useTranslations('schedule')
  const tStatus = useTranslations('appointments.status')
  const tType = useTranslations('appointments.type')
  const fmt = useClinicFormatters()
  const chairs = data.chairs.filter((c) => c.isActive || c.number === a.chairNumber)
  const [chair, setChair] = useState(String(a.chairNumber ?? chairs[0]?.number ?? ''))
  const [cancelling, setCancelling] = useState(false)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [qr, setQr] = useState<{ image: string; url: string; minutes: number } | null>(null)
  const [qrError, setQrError] = useState('')
  const doctor = data.doctors.find((d) => d.id === a.doctorId)
  const status = appointmentStatusConfig[a.status]
  const booked = ['SCHEDULED', 'CONFIRMED'].includes(a.status)

  const run = async (action: DetailAction) => {
    setBusy(true)
    try {
      await onAction(action)
    } finally {
      setBusy(false)
    }
  }

  const reopen = async (itemId: string) => {
    setBusy(true)
    setQrError('')
    try {
      const res = await fetch(`/api/schedule/plan-items/${itemId}`, { method: 'POST' })
      if (res.ok) onChanged()
      else setQrError((await res.json()).error)
    } catch {
      setQrError(t('actionFailed'))
    } finally {
      setBusy(false)
    }
  }

  const showQr = async () => {
    setBusy(true)
    setQrError('')
    try {
      const res = await fetch(`/api/appointments/${a.id}/check-in-qr`, { method: 'POST' })
      const body = await res.json()
      if (res.ok) setQr(body)
      else setQrError(body.error)
    } catch {
      setQrError(t('actionFailed'))
    } finally {
      setBusy(false)
    }
  }

  const row = (label: string, value: React.ReactNode) =>
    value ? (
      <div className="flex gap-3 text-sm">
        <dt className="w-24 shrink-0 text-muted-foreground">{label}</dt>
        <dd className="min-w-0 break-words">{value}</dd>
      </div>
    ) : null

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            <Link href={`/patients/${a.patient.id}`} className="hover:underline">
              {fullName(a.patient)}
            </Link>
            <Badge className={`${status?.bgColor} ${status?.color} border-0`}>
              {tStatus.has(a.status) ? tStatus(a.status) : a.status}
            </Badge>
          </DialogTitle>
          <DialogDescription>{a.appointmentNo}</DialogDescription>
        </DialogHeader>

        <dl className="space-y-2">
          {row(
            t('form.date'),
            fmt.formatDate(`${a.scheduledDate}T12:00:00Z`, { timeZone: 'UTC', weekday: 'short' })
          )}
          {row(
            t('form.time'),
            `${formatTime(a.scheduledTime)} – ${formatTime(toTime(Math.min(bookingInterval(a).end, 1439)))} (${t('minutes', { minutes: a.duration })})`
          )}
          {row(t('form.doctor'), doctor && `Dr. ${fullName(doctor)}`)}
          {row(
            t('form.chair'),
            data.chairs.find((c) => c.number === a.chairNumber)?.name ?? t('form.noChair')
          )}
          {row(
            t('form.type'),
            tType.has(a.appointmentType) ? tType(a.appointmentType) : a.appointmentType
          )}
          {row(
            t('form.phone'),
            <a href={`tel:${a.patient.phone}`} className="inline-flex items-center gap-1 underline">
              <Phone className="h-3 w-3" />
              {a.patient.phone}
            </a>
          )}
          {row(
            t('form.planned'),
            a.planItems.length > 0 && (
              <ul className="space-y-1">
                {a.planItems.map((item) => (
                  <li key={item.id}>
                    {planItemLabel(item)}
                    {canEdit && a.status === 'COMPLETED' && item.status === 'COMPLETED' && (
                      <Button
                        size="sm"
                        variant="link"
                        className="h-auto px-2 py-0"
                        disabled={busy}
                        onClick={() => reopen(item.id)}
                      >
                        {t('action.notDone')}
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )
          )}
          {row(t('form.complaint'), a.chiefComplaint)}
          {row(t('form.notes'), a.notes)}
        </dl>

        {qr && (
          <div className="rounded-md border p-3 text-center text-sm">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qr.image} alt={t('qr.alt')} className="mx-auto h-52 w-52" />
            <p className="mt-2">{t('qr.hint', { minutes: qr.minutes })}</p>
            <Input
              readOnly
              aria-label={t('qr.link')}
              value={qr.url}
              onFocus={(e) => e.target.select()}
              className="mt-2 text-xs"
            />
          </div>
        )}
        {qrError && (
          <p role="alert" className="text-sm text-red-700">
            {qrError}
          </p>
        )}

        {cancelling ? (
          <div className="space-y-2 rounded-md border p-3">
            <label htmlFor="cancel-reason" className="text-sm font-medium">
              {t('cancelReason')}
            </label>
            <Input
              id="cancel-reason"
              autoFocus
              maxLength={190}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setCancelling(false)}>
                {t('action.keep')}
              </Button>
              <Button
                variant="destructive"
                size="sm"
                disabled={busy}
                onClick={() => run({ kind: 'cancel', reason })}
              >
                {t('action.cancelVisit')}
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {canEdit && a.status === 'SCHEDULED' && (
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => run({ kind: 'status', status: 'CONFIRMED' })}
              >
                {t('action.confirm')}
              </Button>
            )}
            {canEdit && booked && (
              <>
                <Button size="sm" disabled={busy} onClick={() => run({ kind: 'checkIn' })}>
                  {t('action.checkIn')}
                </Button>
                <Button size="sm" variant="outline" disabled={busy} onClick={showQr}>
                  <QrCode className="mr-1 h-4 w-4" />
                  {t('action.qr')}
                </Button>
              </>
            )}
            {canEdit && a.status === 'CHECKED_IN' && (
              <div className="flex items-center gap-2">
                <select
                  aria-label={t('form.chair')}
                  className={cn(selectClass, 'h-9 w-36 py-1')}
                  value={chair}
                  onChange={(e) => setChair(e.target.value)}
                >
                  {chairs.map((c) => (
                    <option key={c.id} value={c.number}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <Button
                  size="sm"
                  disabled={busy || !chair}
                  onClick={() => run({ kind: 'start', chairNumber: Number(chair) })}
                >
                  {t('action.start')}
                </Button>
              </div>
            )}
            {canEdit && a.status === 'IN_PROGRESS' && (
              <Button size="sm" disabled={busy} onClick={() => run({ kind: 'complete' })}>
                {t('action.complete')}
              </Button>
            )}
            {canEdit && isMovable(a) && (
              <Button size="sm" variant="outline" onClick={onEdit}>
                {t('action.edit')}
              </Button>
            )}
            {canEdit && booked && (
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => run({ kind: 'status', status: 'NO_SHOW' })}
              >
                {t('action.noShow')}
              </Button>
            )}
            {canEdit && isMovable(a) && (
              <Button
                size="sm"
                variant="ghost"
                className="text-destructive"
                onClick={() => setCancelling(true)}
              >
                {t('action.cancelVisit')}
              </Button>
            )}
            {isMovable(a) && (
              <Button size="sm" variant="outline" asChild>
                <a href={`/api/schedule/export?appointmentId=${a.id}`} download>
                  <CalendarPlus className="mr-1 h-4 w-4" />
                  {t('action.toCalendar')}
                </a>
              </Button>
            )}
            {canEdit && ['IN_PROGRESS', 'COMPLETED', 'NO_SHOW'].includes(a.status) && (
              <Button size="sm" variant="outline" onClick={onRecall}>
                <BellPlus className="mr-1 h-4 w-4" />
                {t('action.recall')}
              </Button>
            )}
            <Link
              href={`/appointments/${a.id}`}
              className="ml-auto text-sm text-primary hover:underline"
            >
              {t('action.fullPage')}
            </Link>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
