'use client'

import { useCallback, useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { useClinicFormatters } from '@/components/i18n/clinic-locale-provider'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Calendar,
  CreditCard,
  FileText,
  History,
  Pill,
  StickyNote,
  Stethoscope,
  TestTube,
  User,
} from 'lucide-react'

interface TimelineEvent {
  id: string
  type: 'appointment' | 'treatment' | 'payment' | 'document' | 'prescription' | 'lab_order' | 'note'
  date: string
  title: string
  description?: string
  status?: string
  metadata?: Record<string, any>
}

/** Everything that happened with a patient, newest first. */
export function PatientActivity({
  patientId,
  canSeeNotes,
}: {
  patientId: string
  canSeeNotes: boolean
}) {
  const t = useTranslations('patients.detail')
  const tAppointment = useTranslations('appointments.status')
  const tTreatment = useTranslations('treatments.status')
  const tBilling = useTranslations('billing.status')
  const fmt = useClinicFormatters()
  const [timelineEvents, setTimelineEvents] = useState<TimelineEvent[]>([])
  const [timelineLoading, setTimelineLoading] = useState(true)
  const [timelineFilter, setTimelineFilter] = useState<string>('all')
  const statusLabel = (type: string, status: string) => {
    const labels = { appointment: tAppointment, treatment: tTreatment, payment: tBilling }[type]
    return labels?.has(status) ? labels(status) : status
  }

  const fetchTimeline = useCallback(async () => {
    try {
      setTimelineLoading(true)
      const typeParam = timelineFilter !== 'all' ? `?type=${timelineFilter}` : ''
      const response = await fetch(`/api/patients/${patientId}/timeline${typeParam}`)
      if (!response.ok) throw new Error('Failed to fetch timeline')

      const data = await response.json()
      setTimelineEvents(data.events)
    } catch (error) {
      console.error('Error fetching timeline:', error)
    } finally {
      setTimelineLoading(false)
    }
  }, [patientId, timelineFilter])
  useEffect(() => {
    fetchTimeline()
  }, [fetchTimeline])

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <div>
          <CardTitle>{t('timelineTitle')}</CardTitle>
          <CardDescription>{t('timelineDesc')}</CardDescription>
        </div>
        <Select value={timelineFilter} onValueChange={setTimelineFilter}>
          <SelectTrigger className="w-[180px]">
            <SelectValue placeholder={t('filterByType')} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t('filter.all')}</SelectItem>
            <SelectItem value="appointment">{t('filter.appointment')}</SelectItem>
            <SelectItem value="treatment">{t('filter.treatment')}</SelectItem>
            <SelectItem value="payment">{t('filter.payment')}</SelectItem>
            <SelectItem value="document">{t('filter.document')}</SelectItem>
            <SelectItem value="prescription">{t('filter.prescription')}</SelectItem>
            <SelectItem value="lab_order">{t('filter.labOrder')}</SelectItem>
            {canSeeNotes && <SelectItem value="note">{t('filter.note')}</SelectItem>}
          </SelectContent>
        </Select>
      </CardHeader>
      <CardContent>
        {timelineLoading ? (
          <div className="space-y-4">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="flex gap-4">
                <Skeleton className="h-10 w-10 rounded-full" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-48" />
                  <Skeleton className="h-3 w-32" />
                </div>
              </div>
            ))}
          </div>
        ) : timelineEvents.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-[200px]">
            <History className="h-12 w-12 text-muted-foreground mb-4" />
            <p className="text-muted-foreground">{t('noEvents')}</p>
          </div>
        ) : (
          <div className="relative">
            {/* Timeline line */}
            <div className="absolute left-5 top-0 bottom-0 w-px bg-border" />

            <div className="space-y-6">
              {timelineEvents.map((event, index) => {
                const getEventIcon = () => {
                  switch (event.type) {
                    case 'appointment':
                      return <Calendar className="h-4 w-4" />
                    case 'treatment':
                      return <Stethoscope className="h-4 w-4" />
                    case 'payment':
                      return <CreditCard className="h-4 w-4" />
                    case 'document':
                      return <FileText className="h-4 w-4" />
                    case 'prescription':
                      return <Pill className="h-4 w-4" />
                    case 'note':
                      return <StickyNote className="h-4 w-4" />
                    case 'lab_order':
                      return <TestTube className="h-4 w-4" />
                    default:
                      return <User className="h-4 w-4" />
                  }
                }

                const getEventColor = () => {
                  switch (event.type) {
                    case 'appointment':
                      return 'bg-blue-100 text-blue-600 border-blue-200'
                    case 'treatment':
                      return 'bg-green-100 text-green-600 border-green-200'
                    case 'payment':
                      return 'bg-yellow-100 text-yellow-600 border-yellow-200'
                    case 'document':
                      return 'bg-purple-100 text-purple-600 border-purple-200'
                    case 'prescription':
                      return 'bg-orange-100 text-orange-600 border-orange-200'
                    case 'lab_order':
                      return 'bg-pink-100 text-pink-600 border-pink-200'
                    default:
                      return 'bg-muted text-muted-foreground border-border'
                  }
                }

                return (
                  <div key={event.id} className="relative flex gap-4 pl-1">
                    {/* Timeline dot */}
                    <div
                      className={`relative z-10 flex h-10 w-10 items-center justify-center rounded-full border-2 ${getEventColor()}`}
                    >
                      {getEventIcon()}
                    </div>

                    {/* Event content */}
                    <div className="flex-1 pb-6">
                      <div className="flex items-start justify-between">
                        <div>
                          <p className="font-medium">{event.title}</p>
                          {event.description && (
                            <p className="text-sm text-muted-foreground">{event.description}</p>
                          )}
                        </div>
                        <div className="text-right">
                          <p className="text-sm text-muted-foreground">
                            {fmt.formatDate(event.date, {
                              day: 'numeric',
                              month: 'long',
                              year: 'numeric',
                            })}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {fmt.formatTime(event.date)}
                          </p>
                        </div>
                      </div>

                      {event.status && (
                        <Badge
                          variant={
                            event.status === 'COMPLETED' || event.status === 'PAID'
                              ? 'default'
                              : event.status === 'CANCELLED'
                                ? 'destructive'
                                : 'secondary'
                          }
                          className="mt-2"
                        >
                          {statusLabel(event.type, event.status)}
                        </Badge>
                      )}

                      {/* Additional metadata display */}
                      {event.metadata && Object.keys(event.metadata).length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-2">
                          {event.metadata.toothNumbers && (
                            <span className="text-xs bg-muted px-2 py-1 rounded">
                              {t('teeth', { teeth: event.metadata.toothNumbers })}
                            </span>
                          )}
                          {!!event.metadata.cost && (
                            <span className="text-xs bg-muted px-2 py-1 rounded">
                              {fmt.formatCurrency(Number(event.metadata.cost))}
                            </span>
                          )}
                          {!!event.metadata.amount && (
                            <span className="text-xs bg-muted px-2 py-1 rounded">
                              {fmt.formatCurrency(Number(event.metadata.amount))}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
