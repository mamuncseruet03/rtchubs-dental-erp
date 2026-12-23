import type { ScheduleDay } from '@/lib/schedule'
import type { Chair } from '@/hooks/use-chairs'

export interface ScheduleAppointment {
  id: string
  appointmentNo: string
  patientId: string
  doctorId: string
  scheduledDate: string
  scheduledTime: string
  duration: number
  chairNumber: number | null
  appointmentType: string
  status: string
  priority: string
  chiefComplaint: string | null
  notes: string | null
  checkedInAt: string | null
  startedAt: string | null
  isVirtual: boolean
  planItems: PlanItem[]
  patient: { id: string; patientId: string; firstName: string; lastName: string; phone: string }
}

/** A procedure of a treatment plan. */
export interface PlanItem {
  id: string
  toothNumbers: string | null
  status: string
  procedure: { name: string }
}

export interface OpenPlanItem extends PlanItem {
  appointmentId: string | null
  procedure: { name: string; defaultDuration: number }
  treatmentPlan: { id: string; title: string }
}

export const planItemLabel = (item: PlanItem) =>
  item.toothNumbers ? `${item.procedure.name} (${item.toothNumbers})` : item.procedure.name

export interface ScheduleDoctor {
  id: string
  firstName: string
  lastName: string
  specialization: string | null
}

export interface ScheduleData {
  from: string
  to: string
  now: { date: string; minutes: number }
  doctors: ScheduleDoctor[]
  chairs: Chair[]
  clinicDays: Record<string, ScheduleDay>
  doctorDays: Record<string, Record<string, ScheduleDay>>
  appointments: ScheduleAppointment[]
}

/** What a click or drag on free time fills in on the booking form. */
export interface Draft {
  date: string
  time: string
  duration: number
  doctorId?: string
  chairNumber?: number | null
  patient?: ScheduleAppointment['patient']
  /** Start with everything still open in this treatment plan. */
  planId?: string
  /** The recall this visit is for. */
  recallId?: string
}

export type AppointmentChange = Partial<
  Pick<
    ScheduleAppointment,
    'scheduledDate' | 'scheduledTime' | 'duration' | 'doctorId' | 'chairNumber' | 'status'
  >
>

/** Visits that are over or called off can't be moved. */
export const isMovable = (a: { status: string }) =>
  ['SCHEDULED', 'CONFIRMED', 'CHECKED_IN', 'IN_PROGRESS'].includes(a.status)

export const DOCTOR_COLORS = [
  '#2563eb',
  '#059669',
  '#d97706',
  '#7c3aed',
  '#db2777',
  '#0d9488',
  '#dc2626',
  '#4f46e5',
]

export const fullName = (p: { firstName: string; lastName: string }) =>
  `${p.firstName} ${p.lastName}`.trim()

export const initials = (p: { firstName: string; lastName: string }) =>
  `${p.firstName.charAt(0)}${p.lastName.charAt(0)}`.toUpperCase()

export const selectClass =
  'h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50'

/** What the session adds to the auth client's own user type (lib/auth.ts). */
export interface SessionUser {
  role?: string
  staffId?: string | null
}
