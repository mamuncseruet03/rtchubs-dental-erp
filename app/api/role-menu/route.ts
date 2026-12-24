import { prisma } from '@/lib/prisma'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { roles } from '@/lib/user-roles'
import { getNavigationForRole } from '@/config/nav'
import { z } from 'zod'
export async function GET() {
  const { error, user, hospitalId } = await requireAuthAndRole()
  if (error || !user || !hospitalId) return error ?? new Response(null, { status: 401 })
  const role = z.enum(roles).parse(user.role)
  const menu = await prisma.roleMenu.findUnique({
    where: { hospitalId_role: { hospitalId, role } },
  })
  return Response.json(menu?.hidden ?? [])
}
export async function PUT(req: Request) {
  const { error, hospitalId } = await requireAuthAndRole(['ADMIN'])
  if (error || !hospitalId) return error ?? new Response(null, { status: 401 })
  const parsed = z
    .object({ role: z.enum(roles).exclude(['ADMIN']), hidden: z.array(z.string()).max(150) })
    .safeParse(await req.json().catch(() => null))
  if (!parsed.success) return new Response(null, { status: 400 })
  const { role, hidden } = parsed.data
  const valid = getNavigationForRole(role).flatMap((s) => s.items.map((i) => i.href))
  if (hidden.some((h) => h === '/dashboard' || !valid.includes(h)))
    return new Response(null, { status: 400 })
  await prisma.roleMenu.upsert({
    where: { hospitalId_role: { hospitalId, role } },
    update: { hidden },
    create: { hospitalId, role, hidden },
  })
  return Response.json({ ok: true })
}
