import type { prisma } from './prisma'

/** The next free number of a clinic's treatments, treatment plans and quotations. */

const next = (prefix: string, last: string | undefined) =>
  `${prefix}${String(last ? parseInt(last.slice(-4)) + 1 : 1).padStart(4, '0')}`

export async function generateTreatmentNo(
  db: Pick<typeof prisma, 'treatment'>,
  hospitalId: string
): Promise<string> {
  const today = new Date()
  const prefix = `TRT${today.getFullYear()}${String(today.getMonth() + 1).padStart(2, '0')}${String(today.getDate()).padStart(2, '0')}`
  const last = await db.treatment.findFirst({
    where: { hospitalId, treatmentNo: { startsWith: prefix } },
    orderBy: { treatmentNo: 'desc' },
  })
  return next(prefix, last?.treatmentNo)
}

export async function generatePlanNumber(
  db: Pick<typeof prisma, 'treatmentPlan'>,
  hospitalId: string
): Promise<string> {
  const today = new Date()
  const prefix = `PLN${today.getFullYear()}${String(today.getMonth() + 1).padStart(2, '0')}`
  const last = await db.treatmentPlan.findFirst({
    where: { hospitalId, planNumber: { startsWith: prefix } },
    orderBy: { planNumber: 'desc' },
  })
  return next(prefix, last?.planNumber)
}

export async function generateQuotationNo(
  db: Pick<typeof prisma, 'quotation'>,
  hospitalId: string
): Promise<string> {
  const today = new Date()
  const prefix = `QUO-${today.getFullYear()}${String(today.getMonth() + 1).padStart(2, '0')}-`
  const last = await db.quotation.findFirst({
    where: { hospitalId, quotationNo: { startsWith: prefix } },
    orderBy: { quotationNo: 'desc' },
  })
  return next(prefix, last?.quotationNo)
}
