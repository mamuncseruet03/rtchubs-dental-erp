export const roles = ['ADMIN', 'DOCTOR', 'RECEPTIONIST', 'LAB_TECH', 'ACCOUNTANT'] as const
export function protectedUser(actor: string, target: { id: string; isHospitalAdmin?: boolean }) {
  return actor === target.id || target.isHospitalAdmin === true
}
