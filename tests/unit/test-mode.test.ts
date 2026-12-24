import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The one-click role sign-in skips the password, so it must not exist unless
// `mode` is exactly "test".
async function signInAs(mode: string | undefined) {
  vi.resetModules()
  vi.stubEnv('mode', mode)
  const { auth } = await import('@/lib/auth')
  return auth.handler(
    new Request('http://localhost:3000/api/auth/sign-in/test-role', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://localhost:3000' },
      body: JSON.stringify({ role: 'NOBODY' }),
    })
  )
}

describe('test mode sign-in', () => {
  beforeEach(() => {
    vi.stubEnv('NEXTAUTH_URL', 'http://localhost:3000')
  })
  afterEach(() => vi.unstubAllEnvs())

  it.each([undefined, '', 'live', 'production', 'TEST', 'test1'])(
    'has no endpoint when mode is %j',
    async (mode) => {
      expect((await signInAs(mode)).status).toBe(404)
    }
  )

  it('has the endpoint when mode is test, and refuses an unknown role', async () => {
    expect((await signInAs('test')).status).toBe(400)
  })
})
