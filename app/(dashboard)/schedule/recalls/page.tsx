'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { ArrowLeft, Loader2, Plus } from 'lucide-react'
import { useClinicFormatters } from '@/components/i18n/clinic-locale-provider'
import { RecallForm } from '@/components/schedule/recall-form'
import { fullName, type SessionUser } from '@/components/schedule/types'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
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
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/hooks/use-toast'
import { useSession } from '@/lib/auth-client'

interface Patient {
  id: string
  patientId: string
  firstName: string
  lastName: string
  phone: string
  email: string | null
}

interface Recall {
  id: string
  reason: string
  dueDate: string
  notes: string | null
  status: 'OPEN' | 'BOOKED' | 'DONE' | 'DISMISSED'
  lastRemindedAt: string | null
  remindError: string | null
  patient: Patient
  nextVisit: string | null
  whatsapp: string | null
  subject: string
  message: string
}

interface Suggestion {
  patient: Patient
  reason: 'FOLLOW_UP' | 'CHECK_UP'
  date: string
}

const TABS = ['due', 'upcoming', 'booked', 'suggestions', 'closed'] as const
type Tab = (typeof TABS)[number]

export default function RecallsPage() {
  const t = useTranslations('schedule.recalls')
  const tSettings = useTranslations('schedule.settings')
  const fmt = useClinicFormatters()
  const { toast } = useToast()
  const { data: session } = useSession()
  const role = (session?.user as SessionUser | undefined)?.role ?? ''
  const canEdit = ['ADMIN', 'DOCTOR', 'RECEPTIONIST'].includes(role)
  const [tab, setTab] = useState<Tab>('due')
  const [today, setToday] = useState('')
  const [recalls, setRecalls] = useState<Recall[] | null>(null)
  const [closed, setClosed] = useState<Recall[]>([])
  const [suggestions, setSuggestions] = useState<Suggestion[]>([])
  const [adding, setAdding] = useState<Partial<Suggestion> | null>(null)
  const [reminding, setReminding] = useState<Recall | null>(null)

  const load = useCallback(async () => {
    try {
      const [open, past, ideas] = await Promise.all(
        ['', '?closed=1', '/suggestions'].map(async (path) => {
          const res = await fetch(`/api/recalls${path}`)
          if (!res.ok) throw new Error()
          return res.json()
        })
      )
      setToday(open.today)
      setRecalls(open.recalls)
      setClosed(past.recalls)
      setSuggestions(ideas.suggestions)
    } catch {
      toast({ variant: 'destructive', title: t('failed') })
    }
  }, [t, toast])

  useEffect(() => {
    load()
  }, [load])

  const change = async (recall: Recall, status: 'OPEN' | 'DONE' | 'DISMISSED') => {
    const res = await fetch(`/api/recalls/${recall.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    }).catch(() => null)
    if (!res?.ok) toast({ variant: 'destructive', title: t('failed') })
    await load()
  }

  const date = (key: string) => fmt.formatDate(`${key}T12:00:00Z`, { timeZone: 'UTC' })
  const lists: Record<Exclude<Tab, 'suggestions'>, Recall[]> = {
    due: (recalls ?? []).filter((r) => r.status === 'OPEN' && r.dueDate <= today),
    upcoming: (recalls ?? []).filter((r) => r.status === 'OPEN' && r.dueDate > today),
    booked: (recalls ?? []).filter((r) => r.status === 'BOOKED'),
    closed,
  }

  const person = (p: Patient) => (
    <p>
      <Link href={`/patients/${p.id}`} className="font-medium hover:underline">
        {fullName(p)}
      </Link>{' '}
      <span className="text-sm text-muted-foreground">
        {p.patientId} · {p.phone}
      </span>
    </p>
  )
  const rowClass = 'flex flex-wrap items-center justify-between gap-3 p-4'

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link
            href="/schedule"
            className="mb-1 inline-flex items-center text-sm text-muted-foreground hover:underline"
          >
            <ArrowLeft className="mr-1 h-4 w-4" />
            {tSettings('back')}
          </Link>
          <h1 className="text-3xl font-bold tracking-tight">{t('title')}</h1>
          <p className="text-muted-foreground">{t('subtitle')}</p>
        </div>
        {canEdit && (
          <Button onClick={() => setAdding({})} disabled={!today}>
            <Plus className="mr-2 h-4 w-4" />
            {t('add')}
          </Button>
        )}
      </div>

      <div className="flex w-fit flex-wrap rounded-md border p-0.5" role="group">
        {TABS.map((key) => (
          <Button
            key={key}
            size="sm"
            variant={tab === key ? 'default' : 'ghost'}
            aria-pressed={tab === key}
            onClick={() => setTab(key)}
          >
            {t(`tab.${key}`)}
            {key !== 'closed' &&
              ` (${key === 'suggestions' ? suggestions.length : lists[key].length})`}
          </Button>
        ))}
      </div>

      {!recalls ? (
        <Skeleton className="h-48 w-full" />
      ) : (
        <Card>
          <CardContent className="divide-y p-0">
            {(tab === 'suggestions' ? suggestions : lists[tab]).length === 0 && (
              <p className="p-6 text-center text-muted-foreground">{t('none')}</p>
            )}
            {tab === 'suggestions'
              ? suggestions.map((s) => (
                  <div key={s.patient.id} className={rowClass}>
                    <div>
                      {person(s.patient)}
                      <p className="text-sm text-muted-foreground">
                        {t(s.reason === 'FOLLOW_UP' ? 'suggestFollowUp' : 'suggestLapsed', {
                          date: date(s.date),
                        })}
                      </p>
                    </div>
                    {canEdit && (
                      <Button size="sm" variant="outline" onClick={() => setAdding(s)}>
                        {t('create')}
                      </Button>
                    )}
                  </div>
                ))
              : lists[tab].map((r) => (
                  <div key={r.id} className={rowClass}>
                    <div className="min-w-0 space-y-1">
                      {person(r.patient)}
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        {t(`reasons.${r.reason}`)} · {t('dueOn', { date: date(r.dueDate) })}
                        {r.status === 'OPEN' && r.dueDate < today && (
                          <Badge variant="destructive">{t('overdue')}</Badge>
                        )}
                        {(r.status === 'DONE' || r.status === 'DISMISSED') && (
                          <Badge variant="secondary">{t(`status.${r.status}`)}</Badge>
                        )}
                      </div>
                      {r.notes && <p className="text-sm text-muted-foreground">{r.notes}</p>}
                      {r.status !== 'DONE' && r.nextVisit && (
                        <p className="text-sm text-muted-foreground">
                          {t('nextVisit', { date: date(r.nextVisit) })}
                        </p>
                      )}
                      {r.remindError ? (
                        <p className="text-sm text-red-700 dark:text-red-400">
                          {t('notSent', { reason: r.remindError })}
                        </p>
                      ) : (
                        r.lastRemindedAt && (
                          <p className="text-sm text-muted-foreground">
                            {t('remindedOn', { date: fmt.formatDate(r.lastRemindedAt) })}
                          </p>
                        )
                      )}
                    </div>
                    {canEdit && (
                      <div className="flex flex-wrap gap-2">
                        {r.status === 'OPEN' && (
                          <>
                            <Button size="sm" variant="outline" onClick={() => setReminding(r)}>
                              {t('remind')}
                            </Button>
                            <Button size="sm" asChild>
                              <Link href={`/schedule?book=${r.patient.id}&recall=${r.id}`}>
                                {t('book')}
                              </Link>
                            </Button>
                            <Button size="sm" variant="outline" onClick={() => change(r, 'DONE')}>
                              {t('done')}
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => change(r, 'DISMISSED')}
                            >
                              {t('dismiss')}
                            </Button>
                          </>
                        )}
                        {tab === 'closed' && (
                          <Button size="sm" variant="outline" onClick={() => change(r, 'OPEN')}>
                            {t('reopen')}
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
          </CardContent>
        </Card>
      )}

      {role === 'ADMIN' && <AutoReminders />}

      {adding && (
        <RecallForm
          today={today}
          patient={adding.patient}
          reason={adding.reason}
          dueDate={adding.patient ? today : undefined}
          onClose={() => setAdding(null)}
          onSaved={() => {
            setAdding(null)
            toast({ title: t('saved') })
            load()
          }}
        />
      )}
      {reminding && (
        <Reminder
          recall={reminding}
          onClose={() => {
            setReminding(null)
            load()
          }}
        />
      )}
    </div>
  )
}

function Reminder({ recall, onClose }: { recall: Recall; onClose: () => void }) {
  const t = useTranslations('schedule.recalls')
  const { toast } = useToast()
  const [message, setMessage] = useState(recall.message)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const send = async (channel: 'EMAIL' | 'SMS' | 'WHATSAPP') => {
    setBusy(true)
    setError('')
    // Opened by the click itself, or the browser blocks it.
    if (channel === 'WHATSAPP') {
      window.open(
        `https://wa.me/${recall.whatsapp}?text=${encodeURIComponent(message)}`,
        '_blank',
        'noopener'
      )
    }
    try {
      const res = await fetch(`/api/recalls/${recall.id}/remind`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channel, subject: recall.subject, message }),
      })
      if (!res.ok) return setError((await res.json().catch(() => ({}))).error || t('failed'))
      toast({ title: t(channel === 'WHATSAPP' ? 'noted' : 'sent') })
      onClose()
    } catch {
      setError(t('failed'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('remindTitle', { name: fullName(recall.patient) })}</DialogTitle>
          <DialogDescription>{t('remindDesc')}</DialogDescription>
        </DialogHeader>
        <div>
          <Label htmlFor="recall-message">{t('text')}</Label>
          <Textarea
            id="recall-message"
            rows={5}
            maxLength={1000}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
        </div>
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        <DialogFooter className="flex-wrap gap-2">
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          <Button
            variant="outline"
            disabled={busy || !recall.whatsapp || !message.trim()}
            onClick={() => send('WHATSAPP')}
          >
            {t('byWhatsapp')}
          </Button>
          <Button variant="outline" disabled={busy || !message.trim()} onClick={() => send('SMS')}>
            {t('bySms')}
          </Button>
          <Button
            disabled={busy || !recall.patient.email || !message.trim()}
            onClick={() => send('EMAIL')}
          >
            {t('byEmail')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function AutoReminders() {
  const t = useTranslations('schedule.recalls')
  const { toast } = useToast()
  const [on, setOn] = useState(false)
  const [days, setDays] = useState('7')
  const [ready, setReady] = useState(false)

  useEffect(() => {
    fetch('/api/recalls/settings')
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((body) => {
        setOn(body.autoRemind)
        setDays(String(body.daysBefore))
        setReady(true)
      })
      .catch(() => {})
  }, [])

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    const res = await fetch('/api/recalls/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ autoRemind: on, daysBefore: Number(days) }),
    }).catch(() => null)
    const body = res?.ok ? null : await res?.json().catch(() => null)
    toast(
      res?.ok
        ? { title: t('settingsSaved') }
        : { variant: 'destructive', title: t('failed'), description: body?.error }
    )
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('auto')}</CardTitle>
        <CardDescription>{t('autoDesc')}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={save} className="flex flex-wrap items-end gap-4">
          <label className="flex h-10 items-center gap-2 text-sm">
            <input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} />
            {t('autoOn')}
          </label>
          <div>
            <Label htmlFor="recall-days">{t('daysBefore')}</Label>
            <Input
              id="recall-days"
              type="number"
              min={0}
              max={60}
              required
              className="w-28"
              value={days}
              onChange={(e) => setDays(e.target.value)}
            />
          </div>
          <Button type="submit" disabled={!ready}>
            {t('saveSettings')}
          </Button>
        </form>
      </CardContent>
    </Card>
  )
}
