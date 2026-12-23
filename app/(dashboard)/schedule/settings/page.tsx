'use client'

import { Suspense, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { ArrowLeft } from 'lucide-react'
import { ChairsEditor } from '@/components/schedule/chairs-editor'
import { HoursEditor } from '@/components/schedule/hours-editor'
import { SpecialDates } from '@/components/schedule/special-dates'
import {
  fullName,
  selectClass,
  type ScheduleDoctor,
  type SessionUser,
} from '@/components/schedule/types'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { useSession } from '@/lib/auth-client'
import { toDateKey } from '@/lib/schedule'

export default function ScheduleSettingsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <ScheduleSettings />
    </Suspense>
  )
}

function ScheduleSettings() {
  const t = useTranslations('schedule.settings')
  const router = useRouter()
  const params = useSearchParams()
  const { data: session } = useSession()
  const user = session?.user as SessionUser | undefined
  const [doctors, setDoctors] = useState<ScheduleDoctor[]>([])

  useEffect(() => {
    let active = true
    fetch(`/api/schedule?from=${toDateKey(new Date())}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => active && body && setDoctors(body.doctors))
      .catch((error) => console.error('Error fetching doctors:', error))
    return () => {
      active = false
    }
  }, [])

  if (!user) return <Skeleton className="h-96 w-full" />
  const admin = user.role === 'ADMIN'
  const wanted = params.get('staffId')
  // A doctor starts on their own hours, an admin on the clinic's.
  const staffId = wanted === 'clinic' ? null : (wanted ?? (admin ? null : (user.staffId ?? null)))
  const canEdit = admin || (user.role === 'DOCTOR' && !!staffId && staffId === user.staffId)

  return (
    <div className="space-y-6">
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-3">
          <Link href="/schedule">
            <ArrowLeft className="mr-2 h-4 w-4" />
            {t('back')}
          </Link>
        </Button>
        <h1 className="text-3xl font-bold tracking-tight">{t('title')}</h1>
        <p className="text-muted-foreground">{t('subtitle')}</p>
      </div>
      <div className="max-w-xs">
        <Label htmlFor="hours-of">{t('hoursOf')}</Label>
        <select
          id="hours-of"
          className={selectClass}
          value={staffId ?? 'clinic'}
          onChange={(e) =>
            router.replace(`/schedule/settings?staffId=${e.target.value}`, { scroll: false })
          }
        >
          <option value="clinic">{t('wholeClinic')}</option>
          {doctors.map((d) => (
            <option key={d.id} value={d.id}>
              Dr. {fullName(d)}
            </option>
          ))}
          {staffId && !doctors.some((d) => d.id === staffId) && (
            <option value={staffId}>{t('staffMember')}</option>
          )}
        </select>
      </div>
      {!canEdit && <p className="text-sm text-muted-foreground">{t('readOnly')}</p>}
      <HoursEditor key={`hours-${staffId}`} staffId={staffId} canEdit={canEdit} />
      <SpecialDates key={`dates-${staffId}`} staffId={staffId} canEdit={canEdit} />
      {admin && !staffId && <ChairsEditor />}
    </div>
  )
}
