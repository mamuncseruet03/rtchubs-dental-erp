import type { Surface } from '@/lib/teeth'

export interface Finding extends Record<Surface, boolean> {
  id: string
  toothNumber: number
  condition: string
  severity: string
  notes: string | null
  diagnosedDate: string
  resolvedDate: string | null
}

interface Doctor {
  id: string
  firstName: string
  lastName: string
}

export interface ClinicalPlan {
  id: string
  planNumber: string
  title: string
  status: string
  estimatedCost: string
  createdAt: string
  consentDate: string | null
  items: {
    id: string
    toothNumbers: string | null
    status: string
    estimatedCost: string
    treatmentId: string | null
    updatedAt: string
    procedure: { name: string; category: string }
  }[]
}

export interface ClinicalVisit {
  id: string
  date: string
  time: string
  reason: string | null
  type: string
  doctor: Doctor
}

/** GET /api/patients/[id]/clinical */
export interface ClinicalData {
  findings: Finding[]
  plans: ClinicalPlan[]
  treatments: {
    id: string
    treatmentNo: string
    toothNumbers: string | null
    status: string
    cost: string
    endTime: string | null
    createdAt: string
    procedure: { name: string; category: string }
    doctor: Doctor
  }[]
  procedures: { id: string; name: string; category: string; basePrice: string }[]
  doctors: Doctor[]
  nextVisit: ClinicalVisit | null
  lastVisit: ClinicalVisit | null
  balance: { billed: number; paid: number; due: number }
}

/** Plans the chart can still add to (see the plan-items route). */
export const isOpenPlan = (plan: { status: string }) => ['DRAFT', 'PROPOSED'].includes(plan.status)

export const planProgress = (items: { status: string }[]) => {
  const counted = items.filter((i) => i.status !== 'CANCELLED')
  const done = counted.filter((i) => i.status === 'COMPLETED').length
  return {
    done,
    total: counted.length,
    percent: counted.length ? Math.round((done / counted.length) * 100) : 0,
  }
}

/** When a planned procedure was done. */
const itemDone = (item: ClinicalPlan['items'][number], data: ClinicalData) => {
  const treatment = data.treatments.find((x) => x.id === item.treatmentId)
  return treatment?.endTime ?? item.updatedAt
}

/** What the record held at the end of a moment in the past. */
export function clinicalAt(data: ClinicalData, end: Date): ClinicalData {
  const by = (date: string | null) => !!date && new Date(date) <= end
  return {
    ...data,
    findings: data.findings
      .filter((f) => by(f.diagnosedDate))
      .map((f) => (by(f.resolvedDate) ? f : { ...f, resolvedDate: null })),
    treatments: data.treatments.filter((x) =>
      by(x.status === 'COMPLETED' ? (x.endTime ?? x.createdAt) : x.createdAt)
    ),
    plans: data.plans
      .filter((p) => by(p.createdAt))
      .map((plan) => ({
        ...plan,
        items: plan.items.map((item) =>
          item.status === 'COMPLETED' && !by(itemDone(item, data))
            ? { ...item, status: 'PENDING', treatmentId: null }
            : item
        ),
      })),
  }
}
