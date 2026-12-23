import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'
import { getChairs } from '@/lib/schedule-data'
import { chairSchema } from '@/lib/schedule-schema'

/** GET /api/schedule/chairs: the clinic's chairs, switched-off ones included. */
export async function GET() {
  const { error, hospitalId } = await requireAuthAndRole()
  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  try {
    return NextResponse.json({ chairs: await getChairs(hospitalId) })
  } catch (error) {
    logger.error({ err: error }, 'Error loading chairs:')
    return NextResponse.json(
      { error: await translateError('Failed to load the chairs') },
      { status: 500 }
    )
  }
}

/** POST /api/schedule/chairs: adds a chair with the next free number. */
export async function POST(request: NextRequest) {
  const { error, hospitalId } = await requireAuthAndRole(['ADMIN'])
  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  try {
    const parsed = chairSchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) {
      return NextResponse.json(
        { error: await translateError('A chair needs a name and a color') },
        { status: 400 }
      )
    }
    // An old appointment may name a higher number than any chair has now.
    const [chairs, used] = await Promise.all([
      getChairs(hospitalId),
      prisma.appointment.aggregate({ where: { hospitalId }, _max: { chairNumber: true } }),
    ])
    const number = Math.max(0, used._max.chairNumber ?? 0, ...chairs.map((c) => c.number)) + 1
    const chair = await prisma.chair.create({ data: { ...parsed.data, hospitalId, number } })
    return NextResponse.json(chair, { status: 201 })
  } catch (error) {
    logger.error({ err: error }, 'Error creating chair:')
    return NextResponse.json(
      { error: await translateError('Failed to save the chair') },
      { status: 500 }
    )
  }
}
