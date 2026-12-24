// Test mode: `mode=test` in .env puts one button per staff role on the login
// page, which signs in as that role's demo user without a password.
//
// The demo users' passwords are published in docs/DEVELOPMENT.md, so only these
// accounts can be reached this way, never one a clinic made itself.
export const DEMO_USERS = [
  { role: 'ADMIN', email: 'admin@demo-dental.com' },
  { role: 'DOCTOR', email: 'doctor@demo-dental.com' },
  { role: 'RECEPTIONIST', email: 'reception@demo-dental.com' },
  { role: 'LAB_TECH', email: 'lab@demo-dental.com' },
  { role: 'ACCOUNTANT', email: 'accounts@demo-dental.com' },
] as const

export type DemoRole = (typeof DEMO_USERS)[number]['role']

/** Off unless `mode` is exactly "test". Server only: the browser can't read it. */
export function isTestMode(): boolean {
  return process.env.mode === 'test'
}
