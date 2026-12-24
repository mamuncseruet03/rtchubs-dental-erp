import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'
import { chairSchema } from '@/lib/schedule-schema'

type Context = { params: Promise<{ id: string }> }

/** PUT /api/schedule/chairs/[id]: renames, recolors, or switches it on or off. */
export async function PUT(request: NextRequest, { params }: Context) {
  const { error, hospitalId } = await requireAuthAndRole(['ADMIN'])
  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  try {
    const { id } = await params
    const parsed = chairSchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) {
      return NextResponse.json(
        { error: await translateError('A chair needs a name and a color') },
        { status: 400 }
      )
    }
    const chair = await prisma.chair.findFirst({ where: { id, hospitalId } })
    if (!chair) {
      return NextResponse.json({ error: await translateError('Chair not found') }, { status: 404 })
    }
    return NextResponse.json(await prisma.chair.update({ where: { id }, data: parsed.data }))
  } catch (error) {
    logger.error({ err: error }, 'Error updating chair:')
    return NextResponse.json(
      { error: await translateError('Failed to save the chair') },
      { status: 500 }
    )
  }
}

/** DELETE /api/schedule/chairs/[id]: only a chair no appointment names. */
export async function DELETE(_: NextRequest, { params }: Context) {
  const { error, hospitalId } = await requireAuthAndRole(['ADMIN'])
  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  try {
    const { id } = await params
    const chair = await prisma.chair.findFirst({ where: { id, hospitalId } })
    if (!chair) {
      return NextResponse.json({ error: await translateError('Chair not found') }, { status: 404 })
    }
    const [used, total] = await Promise.all([
      prisma.appointment.count({ where: { hospitalId, chairNumber: chair.number } }),
      prisma.chair.count({ where: { hospitalId } }),
    ])
    if (used > 0) {
      return NextResponse.json(
        { error: await translateError('This chair has appointments. Switch it off instead.') },
        { status: 409 }
      )
    }
    if (total <= 1) {
      return NextResponse.json(
        { error: await translateError('The clinic needs at least one chair') },
        { status: 409 }
      )
    }
    await prisma.chair.delete({ where: { id } })
    return NextResponse.json({ success: true })
  } catch (error) {
    logger.error({ err: error }, 'Error deleting chair:')
    return NextResponse.json(
      { error: await translateError('Failed to delete the chair') },
      { status: 500 }
    )
  }
}
