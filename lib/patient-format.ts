/**
 * A stored blood group (`O_POSITIVE`) as the patient forms write it (`O+`).
 * Anything else is shown as stored.
 */
export function bloodGroupLabel(value: string | null | undefined): string {
  if (!value) return ''
  return value.replace(/_POSITIVE$/, '+').replace(/_NEGATIVE$/, '-')
}

/** Whole years since birth, or the age given instead of a date of birth. */
export function patientAge(
  patient: { dateOfBirth?: string | Date | null; age?: number | null },
  now = new Date()
): number | null {
  if (!patient.dateOfBirth) return patient.age ?? null
  const born = new Date(patient.dateOfBirth)
  const years = now.getUTCFullYear() - born.getUTCFullYear()
  const birthday = Date.UTC(now.getUTCFullYear(), born.getUTCMonth(), born.getUTCDate())
  return now.getTime() < birthday ? years - 1 : years
}

/** Patients copied in to try things out (see scripts/remove-demo-patients.ts). */
export const DEMO_PREFIX = 'DEMO-'
