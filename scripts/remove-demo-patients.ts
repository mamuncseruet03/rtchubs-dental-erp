/**
 * Remove the demo patients, and everything recorded for them.
 *
 *   npm run demo:remove            shows what would be removed
 *   npm run demo:remove -- --yes   removes it
 *
 * Demo patients are those whose patient ID starts with "DEMO-", which the app
 * never gives out itself. Demo staff (employee ID "DEMO-") go too, unless they
 * are named in another patient's record. It is all or nothing: if anything
 * cannot be removed, nothing is.
 */
import { DEMO_PREFIX } from '../lib/patient-format'
import { prisma } from '../lib/prisma'

async function main() {
  const patients = await prisma.patient.findMany({
    where: { patientId: { startsWith: DEMO_PREFIX } },
    select: { id: true, patientId: true, firstName: true, lastName: true, _count: true },
  })
  for (const p of patients) {
    const held = Object.entries(p._count).filter(([, count]) => count > 0)
    console.log(
      `${p.patientId} ${p.firstName} ${p.lastName}: ${held.map(([k, n]) => `${n} ${k}`).join(', ')}`
    )
  }
  if (patients.length === 0) console.log('There are no demo patients.')
  if (!process.argv.includes('--yes')) {
    if (patients.length) console.log('Nothing was removed. Add "-- --yes" to remove them.')
    return
  }

  const where = { patientId: { in: patients.map((p) => p.id) } }
  await prisma.$transaction(
    async (tx) => {
      await tx.document.deleteMany({ where })
      await tx.payment.deleteMany({ where: { invoice: where } })
      await tx.paymentPlan.deleteMany({ where })
      await tx.invoice.deleteMany({ where })
      await tx.quotation.deleteMany({ where })
      await tx.insuranceClaim.deleteMany({ where })
      await tx.preAuthorization.deleteMany({ where })
      await tx.patientInsurance.deleteMany({ where })
      await tx.patientMembership.deleteMany({ where })
      await tx.patientRiskScore.deleteMany({ where })
      await tx.labOrder.deleteMany({ where })
      await tx.prescription.deleteMany({ where })
      await tx.treatmentPlan.deleteMany({ where })
      await tx.treatment.deleteMany({ where })
      await tx.videoConsultation.deleteMany({ where })
      await tx.appointment.deleteMany({ where })
      await tx.dentalChartEntry.deleteMany({ where })
      await tx.patientCommunicationPreference.deleteMany({ where })
      await tx.sMSLog.deleteMany({ where })
      await tx.emailLog.deleteMany({ where })
      // Notes, recalls and the medical history go with the patient.
      await tx.patient.deleteMany({ where: { id: where.patientId } })
      // A staff member goes with their user.
      await tx.user.deleteMany({
        where: {
          staff: {
            employeeId: { startsWith: DEMO_PREFIX },
            appointments: { none: {} },
            treatments: { none: {} },
            prescriptions: { none: {} },
          },
        },
      })
    },
    { timeout: 60_000 }
  )
  console.log(`Removed ${patients.length} demo patient(s).`)
}

main()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
