import type { prisma } from './prisma'
import { FREED_STATUSES } from './schedule'

/**
 * What a visit was booked for: procedures of a treatment plan, and a recall.
 * Both follow the visit: booked with it, done with it, open again without it.
 */
type Db = Pick<typeof prisma, 'treatmentPlanItem' | 'treatmentPlan' | 'recall'>

/**
 * Procedures still to be booked. One whose visit was called off somewhere that
 * doesn't update it, or was deleted, counts too.
 */
export const openPlanItems = (hospitalId: string, patientId: string, appointmentId?: string) => ({
  treatmentPlan: {
    hospitalId,
    patientId,
    status: { notIn: ['COMPLETED' as const, 'CANCELLED' as const] },
  },
  OR: [
    { status: 'PENDING' as const },
    { status: 'SCHEDULED' as const, appointmentId: null },
    {
      status: 'SCHEDULED' as const,
      appointment: { status: { in: [...FREED_STATUSES] } },
    },
    ...(appointmentId ? [{ appointmentId }] : []),
  ],
})

/** Whether these are this patient's and nothing else has taken them. */
export async function canBook(
  db: Db,
  options: {
    hospitalId: string
    patientId: string
    appointmentId?: string
    planItemIds: unknown
    recallId?: unknown
  }
): Promise<boolean> {
  const { hospitalId, patientId, appointmentId, planItemIds, recallId } = options
  if (!Array.isArray(planItemIds) || !planItemIds.every((id) => typeof id === 'string')) {
    return false
  }
  const wanted = [...new Set(planItemIds as string[])]
  if (wanted.length > 0) {
    const found = await db.treatmentPlanItem.count({
      where: { ...openPlanItems(hospitalId, patientId, appointmentId), id: { in: wanted } },
    })
    if (found !== wanted.length) return false
  }
  if (recallId) {
    if (typeof recallId !== 'string') return false
    return (await db.recall.count({ where: { id: recallId, hospitalId, patientId } })) === 1
  }
  return true
}

/** Makes these the visit's procedures; any others it had are open again. */
export async function linkPlanItems(db: Db, appointmentId: string, planItemIds: string[]) {
  await db.treatmentPlanItem.updateMany({
    where: { appointmentId, id: { notIn: planItemIds }, status: { not: 'COMPLETED' } },
    data: { status: 'PENDING', appointmentId: null },
  })
  await db.treatmentPlanItem.updateMany({
    where: { id: { in: planItemIds }, status: { in: ['PENDING', 'SCHEDULED'] } },
    data: { status: 'SCHEDULED', appointmentId },
  })
}

export async function linkRecall(db: Db, appointmentId: string, recallId: string) {
  await db.recall.update({
    where: { id: recallId },
    data: { status: 'BOOKED', appointmentId },
  })
}

/** Closes plans under way that have nothing left to do. */
export async function finishPlans(db: Pick<Db, 'treatmentPlan'>, item: object) {
  await db.treatmentPlan.updateMany({
    where: {
      status: 'IN_PROGRESS',
      items: { some: item, none: { status: { in: ['PENDING', 'SCHEDULED', 'IN_PROGRESS'] } } },
    },
    data: { status: 'COMPLETED', completedDate: new Date() },
  })
}

/** Carries a visit's new status over to what it was booked for. */
export async function syncVisit(db: Db, appointmentId: string, status: string) {
  if ((FREED_STATUSES as readonly string[]).includes(status)) {
    await db.treatmentPlanItem.updateMany({
      where: { appointmentId, status: { not: 'COMPLETED' } },
      data: { status: 'PENDING', appointmentId: null },
    })
    await db.recall.updateMany({
      where: { appointmentId, status: 'BOOKED' },
      data: { status: 'OPEN', appointmentId: null },
    })
  } else if (status === 'IN_PROGRESS' || status === 'COMPLETED') {
    await db.treatmentPlanItem.updateMany({
      where: { appointmentId, status: { in: ['SCHEDULED', 'IN_PROGRESS'] } },
      data: { status },
    })
    if (status === 'COMPLETED') {
      await finishPlans(db, { appointmentId })
      await db.recall.updateMany({
        where: { appointmentId, status: 'BOOKED' },
        data: { status: 'DONE' },
      })
    }
  }
}
