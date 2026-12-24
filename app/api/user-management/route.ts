import { prisma } from '@/lib/prisma'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { protectedUser, roles } from '@/lib/user-roles'
import { z } from 'zod'
export async function GET() {
  const { error, hospitalId, user } = await requireAuthAndRole(['ADMIN'])
  if (error || !hospitalId || !user) return error ?? new Response(null, { status: 401 })
  const users = await prisma.user.findMany({
    where: { hospitalId },
    orderBy: { name: 'asc' },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      isHospitalAdmin: true,
      isActive: true,
      mustChangePassword: true,
      staff: { select: { id: true, employeeId: true } },
    },
  })
  const menus = await prisma.roleMenu.findMany({
    where: { hospitalId },
    select: { role: true, hidden: true },
  })
  return Response.json({
    users: users.map((u) => ({ ...u, protected: protectedUser(user.id, u) })),
    menus: Object.fromEntries(menus.map((m) => [m.role, m.hidden])),
  })
}
const change = z.object({
  id: z.string().min(1),
  role: z.enum(roles),
  isActive: z.boolean(),
  previousRole: z.enum(roles),
  previousActive: z.boolean(),
})
export async function PATCH(req: Request) {
  const { error, hospitalId, user } = await requireAuthAndRole(['ADMIN'])
  if (error || !hospitalId || !user) return error ?? new Response(null, { status: 401 })
  const data = change.safeParse(await req.json().catch(() => null))
  if (!data.success) return Response.json({ error: 'Invalid account or role.' }, { status: 400 })
  const { id, role, isActive, previousRole, previousActive } = data.data
  if (id === user.id)
    return Response.json({ error: 'You cannot change your own access.' }, { status: 403 })
  const saved = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM Hospital WHERE id=${hospitalId} FOR UPDATE`
    const admin = await tx.user.findFirst({
      where: { id: user.id, hospitalId, isActive: true, role: 'ADMIN' },
      select: { id: true },
    })
    if (!admin) return false
    const result = await tx.user.updateMany({
      where: {
        id,
        hospitalId,
        isHospitalAdmin: false,
        isActive: previousActive,
        role: previousRole,
      },
      data: { role, isActive },
    })
    if (!result.count) return false
    await tx.staff.updateMany({ where: { hospitalId, userId: id }, data: { isActive } })
    await tx.baSession.deleteMany({ where: { userId: id } })
    return true
  })
  return saved
    ? Response.json({ ok: true })
    : Response.json(
        { error: 'Account protected or changed. Reload before trying again.' },
        { status: 409 }
      )
}
