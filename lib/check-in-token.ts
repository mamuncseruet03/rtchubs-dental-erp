import { SignJWT, jwtVerify } from 'jose'

/**
 * The token in a check-in QR code: names one appointment for 15 minutes. Its
 * key is derived from NEXTAUTH_SECRET rather than being it, so a check-in token
 * can never pass for a sign-in token, which is signed with the secret itself.
 */
const AUDIENCE = 'appointment-check-in'
export const CHECK_IN_MINUTES = 15

// Without the setting, development gets a key that lasts until a restart (kept
// on globalThis because routes and pages load this file separately).
const store = globalThis as typeof globalThis & { checkInSecret?: string }
const developmentSecret =
  process.env.NODE_ENV === 'production' ? undefined : (store.checkInSecret ??= crypto.randomUUID())

const key = () => {
  const secret = process.env.NEXTAUTH_SECRET || developmentSecret
  if (!secret) throw new Error('NEXTAUTH_SECRET is not set')
  return new TextEncoder().encode(`${AUDIENCE}:${secret}`)
}

export function createCheckInToken(appointmentId: string, hospitalId: string): Promise<string> {
  return new SignJWT({ appointmentId, hospitalId })
    .setProtectedHeader({ alg: 'HS256' })
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${CHECK_IN_MINUTES}m`)
    .sign(key())
}

export async function readCheckInToken(
  token: string
): Promise<{ appointmentId: string; hospitalId: string } | null> {
  try {
    const { payload } = await jwtVerify(token, key(), {
      algorithms: ['HS256'],
      audience: AUDIENCE,
    })
    const { appointmentId, hospitalId } = payload
    if (typeof appointmentId !== 'string' || typeof hospitalId !== 'string') return null
    return { appointmentId, hospitalId }
  } catch {
    return null
  }
}
