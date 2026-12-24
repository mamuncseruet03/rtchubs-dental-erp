'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import {
  Banknote,
  CalendarCheck,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  FileText,
  FlaskConical,
  HeartPulse,
  History,
  Loader2,
  Mail,
  MessageSquare,
  Pill,
  Receipt,
  StickyNote,
  Stethoscope,
  User,
  UserPlus,
  type LucideIcon,
} from 'lucide-react'
import { useClinicFormatters } from '@/components/i18n/clinic-locale-provider'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  TIMELINE_CATEGORIES,
  timelinePeriod,
  type TimelineCategory,
  type TimelineEvent,
  type TimelineKind,
} from '@/lib/timeline'

const ICONS: Record<TimelineKind, LucideIcon> = {
  visit: CalendarCheck,
  registered: UserPlus,
  performed: Stethoscope,
  treatment: Stethoscope,
  planCreated: ClipboardList,
  planItemDone: ClipboardCheck,
  prescription: Pill,
  labOrder: FlaskConical,
  note: StickyNote,
  estimateAccepted: ClipboardCheck,
  invoice: Receipt,
  payment: Banknote,
  medicalHistory: HeartPulse,
  document: FileText,
  sms: MessageSquare,
  email: Mail,
}
const PAGE = 50

/** The day on the viewer's calendar, as YYYY-MM-DD. */
const dayOf = (date: Date) =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((n) => String(n).padStart(2, '0'))
    .join('-')

/** Everything that happened with a patient, newest first. */
export function PatientActivity({
  patientId,
  canSeeNotes,
}: {
  patientId: string
  canSeeNotes: boolean
}) {
  const t = useTranslations('record.activity')
  const [filter, setFilter] = useState<TimelineCategory | 'all'>('all')
  const [events, setEvents] = useState<TimelineEvent[]>([])
  const [total, setTotal] = useState(0)
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')

  const load = useCallback(
    async (offset: number, signal?: AbortSignal) => {
      setState('loading')
      const query = new URLSearchParams({ limit: String(PAGE), offset: String(offset) })
      if (filter !== 'all') query.set('category', filter)
      try {
        const res = await fetch(`/api/patients/${patientId}/timeline?${query}`, { signal })
        if (!res.ok) throw new Error()
        const data = await res.json()
        if (signal?.aborted) return
        setEvents((shown) => [...(offset ? shown : []), ...(data.events ?? [])])
        setTotal(data.total ?? 0)
        setState('ready')
      } catch {
        if (!signal?.aborted) setState('failed')
      }
    },
    [patientId, filter]
  )
  useEffect(() => {
    // A slower answer to an earlier filter must not replace this one's.
    const controller = new AbortController()
    setEvents([])
    load(0, controller.signal)
    return () => controller.abort()
  }, [load])

  const filters = (['all', ...TIMELINE_CATEGORIES] as const).filter(
    (c) => canSeeNotes || (c !== 'notes' && c !== 'communications')
  )
  const today = dayOf(new Date())

  return (
    <Card>
      <CardContent className="space-y-6 pt-6">
        <div className="flex flex-wrap gap-2" role="group" aria-label={t('filterLabel')}>
          {filters.map((key) => (
            <Button
              key={key}
              size="sm"
              variant={filter === key ? 'default' : 'outline'}
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
            >
              {t(`filter.${key}`)}
            </Button>
          ))}
        </div>

        {state === 'failed' ? (
          <div className="space-y-3 py-12 text-center">
            <p className="text-destructive">{t('failed')}</p>
            <Button variant="outline" size="sm" onClick={() => load(events.length)}>
              {t('retry')}
            </Button>
          </div>
        ) : state === 'loading' && events.length === 0 ? (
          <Loader2 className="mx-auto my-12 h-6 w-6 animate-spin" aria-label={t('loading')} />
        ) : events.length === 0 ? (
          <div className="flex flex-col items-center gap-3 py-12">
            <History className="h-10 w-10 text-muted-foreground" />
            <p className="text-muted-foreground">{t('empty')}</p>
            {filter !== 'all' && (
              <Button variant="outline" size="sm" onClick={() => setFilter('all')}>
                {t('showAll')}
              </Button>
            )}
          </div>
        ) : (
          <>
            <ol className="relative ml-4 space-y-3 border-l pl-6">
              {events.map((event, i) => {
                const period = timelinePeriod(dayOf(new Date(event.date)), today)
                const before = events[i - 1]
                const isFirst =
                  !before || timelinePeriod(dayOf(new Date(before.date)), today) !== period
                return (
                  <li key={event.id}>
                    {isFirst && (
                      <h3 className="mt-6 mb-3 text-xs font-semibold text-muted-foreground uppercase first:mt-0">
                        {t(`period.${period}`)}
                      </h3>
                    )}
                    <Entry event={event} />
                  </li>
                )
              })}
            </ol>
            <div className="space-y-2 text-center text-sm text-muted-foreground">
              {events.length < total ? (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={state === 'loading'}
                  onClick={() => load(events.length)}
                >
                  {t('more')}
                </Button>
              ) : (
                <p>{t('end')}</p>
              )}
              <p>{t('count', { count: total })}</p>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}

function Entry({ event }: { event: TimelineEvent }) {
  const t = useTranslations('record.activity')
  const tVisit = useTranslations('appointments.type')
  const tVisitStatus = useTranslations('appointments.status')
  const tTreatment = useTranslations('treatments.status')
  const tInvoice = useTranslations('billing.status')
  const tMethod = useTranslations('billing.paymentMethods')
  const tPayment = useTranslations('billing.paymentStatus')
  const tNote = useTranslations('record.notes')
  const tDocument = useTranslations('patients.detail.docTypes')
  const fmt = useClinicFormatters()
  const Icon = ICONS[event.kind]

  const label = (of: ReturnType<typeof useTranslations>, key?: string) =>
    key && (of.has(key) ? of(key) : key)
  const name = event.name ?? label(tVisit, event.visitType)
  const status = label(
    event.kind === 'visit' ? tVisitStatus : event.kind === 'invoice' ? tInvoice : tTreatment,
    event.status
  )
  const chips = [
    status,
    event.with && t('with', { name: event.with }),
    event.place,
    event.teeth && t('teeth', { teeth: event.teeth }),
    event.amount !== undefined && fmt.formatCurrency(event.amount),
    label(tMethod, event.method),
    label(tPayment, event.paymentStatus),
    event.noteType && tNote(`type.${event.noteType}`),
    label(tDocument, event.documentType),
    event.messageStatus && t(`message.${event.messageStatus}`),
  ].filter(Boolean)
  const isDone = ['performed', 'planItemDone', 'payment', 'estimateAccepted'].includes(event.kind)

  const body = (
    <>
      <span
        aria-hidden
        className="absolute -left-10 flex h-8 w-8 items-center justify-center rounded-full border bg-background"
      >
        <Icon className="h-4 w-4" />
      </span>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1 space-y-2">
          <p className="font-medium break-words">
            {t(`kind.${event.kind}`)}
            {name && `: ${name}`}
          </p>
          {event.text && <p className="text-sm break-words whitespace-pre-wrap">{event.text}</p>}
          {chips.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {chips.map((chip, i) => (
                <span key={i} className="rounded-full bg-muted px-2.5 py-0.5 text-xs">
                  {chip}
                </span>
              ))}
            </div>
          )}
          <div className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
            <time dateTime={new Date(event.date).toISOString()}>
              {fmt.formatDate(event.date, { day: 'numeric', month: 'short', year: 'numeric' })},{' '}
              {fmt.formatTime(event.date)}
            </time>
            {event.by && (
              <span className="flex items-center gap-1">
                <User className="h-3 w-3" />
                {t('by', { name: event.by })}
              </span>
            )}
          </div>
        </div>
        {event.href && <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-muted-foreground" />}
      </div>
    </>
  )
  const box = `relative block rounded-lg border p-4 ${isDone ? 'border-l-4 border-l-green-600' : ''}`
  return event.href ? (
    <Link href={event.href} className={`${box} hover:border-primary`}>
      {body}
    </Link>
  ) : (
    <div className={box}>{body}</div>
  )
}
