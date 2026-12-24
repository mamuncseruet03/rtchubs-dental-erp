import type { BetterAuthPlugin } from 'better-auth'
import { APIError, createAuthEndpoint } from 'better-auth/api'
import { setSessionCookie } from 'better-auth/cookies'
import { z } from 'zod'
import { DEMO_USERS, isTestMode } from './test-mode'

/**
 * POST /api/auth/sign-in/test-role: signs in as a role's demo user with no
 * password. lib/auth adds this plugin only in test mode, so the endpoint does
 * not exist otherwise; the check in the handler is a second lock.
 *
 * The session goes through the same database hooks as a password sign-in, so
 * inactive accounts are refused and the audit log records it.
 */
export function testRoleSignIn() {
  return {
    id: 'test-role-sign-in',
    endpoints: {
      signInTestRole: createAuthEndpoint(
        '/sign-in/test-role',
        { method: 'POST', body: z.object({ role: z.string() }) },
        async (ctx) => {
          if (!isTestMode()) throw new APIError('NOT_FOUND')

          const demo = DEMO_USERS.find((d) => d.role === ctx.body.role)
          if (!demo) throw new APIError('BAD_REQUEST', { message: 'Unknown role' })

          const found = await ctx.context.internalAdapter.findUserByEmail(demo.email)
          // The role is checked too, in case the demo user was given another one.
          if (!found || (found.user as { role?: string }).role !== demo.role) {
            throw new APIError('NOT_FOUND', { message: 'No demo user for this role' })
          }

          const session = await ctx.context.internalAdapter.createSession(found.user.id)
          if (!session) throw new APIError('INTERNAL_SERVER_ERROR')
          await setSessionCookie(ctx, { session, user: found.user })
          return ctx.json({ success: true })
        }
      ),
    },
  } satisfies BetterAuthPlugin
}
