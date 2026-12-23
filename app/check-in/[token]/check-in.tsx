'use client'

import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { CheckCircle2, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { formatTime } from '@/lib/appointment-utils'

interface Visit {
  clinic: string
  time: string
  status: string
}

/** Checks in on a button press, so that a link preview can't do it. */
export function CheckIn({ token }: { token: string }) {
  const t = useTranslations('schedule.checkIn')
  const [visit, setVisit] = useState<Visit | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const call = async (method: 'GET' | 'POST') => {
    setBusy(true)
    setError('')
    try {
      const res = await fetch(`/api/check-in/${encodeURIComponent(token)}`, { method })
      const body = await res.json()
      if (res.ok) setVisit(body)
      else setError(body.error)
    } catch {
      setError(t('failed'))
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    call('GET')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  const arrived = visit && ['CHECKED_IN', 'IN_PROGRESS', 'COMPLETED'].includes(visit.status)
  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/40 p-4">
      <Card className="w-full max-w-sm">
        <CardContent className="space-y-4 p-6 text-center">
          {visit && (
            <>
              <h1 className="text-xl font-bold">{visit.clinic}</h1>
              <p className="text-muted-foreground">
                {t('yourVisit', { time: formatTime(visit.time) })}
              </p>
            </>
          )}
          {arrived ? (
            <div role="status" className="space-y-2">
              <CheckCircle2 className="mx-auto h-12 w-12 text-green-600" />
              <p className="font-medium">{t('done')}</p>
              <p className="text-sm text-muted-foreground">{t('takeSeat')}</p>
            </div>
          ) : (
            <>
              {error && <p role="alert">{error}</p>}
              {visit && !error && (
                <Button size="lg" className="w-full" disabled={busy} onClick={() => call('POST')}>
                  {t('button')}
                </Button>
              )}
              {busy && <Loader2 className="mx-auto h-5 w-5 animate-spin" />}
            </>
          )}
        </CardContent>
      </Card>
    </main>
  )
}
