/** The patient page's Activity tab: its filters, and what an entry holds. */
export const TIMELINE_CATEGORIES = [
  'visits',
  'treatments',
  'notes',
  'financial',
  'medical',
  'documents',
  'communications',
] as const
export type TimelineCategory = (typeof TIMELINE_CATEGORIES)[number]

export type TimelineKind =
  | 'visit'
  | 'registered'
  | 'performed'
  | 'treatment'
  | 'planCreated'
  | 'planItemDone'
  | 'prescription'
  | 'labOrder'
  | 'note'
  | 'estimateAccepted'
  | 'invoice'
  | 'payment'
  | 'medicalHistory'
  | 'document'
  | 'sms'
  | 'email'

export interface TimelineEvent {
  id: string
  category: TimelineCategory
  kind: TimelineKind
  date: Date | string
  /** The procedure, number, file or subject it is about. */
  name?: string
  text?: string
  teeth?: string
  amount?: number
  /** Who did it. */
  by?: string
  /** Who a visit was with, and where. */
  with?: string
  place?: string
  href?: string
  status?: string
  visitType?: string
  noteType?: string
  method?: string
  /** Only if the payment did not simply go through. */
  paymentStatus?: string
  documentType?: string
  messageStatus?: string
}

export type TimelinePeriod = 'ahead' | 'today' | 'week' | 'month' | 'earlier'

/** How long ago a day was, for the headings; both days as YYYY-MM-DD. */
export function timelinePeriod(day: string, today: string): TimelinePeriod {
  const days = Math.round((Date.parse(today) - Date.parse(day)) / 86_400_000)
  if (days < 0) return 'ahead'
  if (days === 0) return 'today'
  if (days < 7) return 'week'
  return days < 31 ? 'month' : 'earlier'
}
