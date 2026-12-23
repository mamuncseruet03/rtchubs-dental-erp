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
  items: {
    id: string
    toothNumbers: string | null
    status: string
    estimatedCost: string
    treatmentId: string | null
    procedure: { name: string; category: string }
  }[]
}

export interface ClinicalVisit {
  id: string
  date: string
  time: string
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
