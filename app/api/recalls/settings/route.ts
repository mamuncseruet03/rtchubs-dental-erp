import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'
import { AUTO_KEY, DAYS_KEY, DEFAULT_DAYS_BEFORE } from '@/lib/recalls'

const settingsSchema = z.object({
  autoRemind: z.boolean(),
  daysBefore: z.number().int().min(0).max(60),
})

/** GET /api/recalls/settings: whether reminders go out by themselves, and when. */
export async function GET() {
  const { error, hospitalId } = await requireAuthAndRole()
  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  try {
    const rows = await prisma.setting.findMany({
      where: { hospitalId, key: { in: [AUTO_KEY, DAYS_KEY] } },
    })
    const value = (key: string) => rows.find((r) => r.key === key)?.value
    return NextResponse.json({
      autoRemind: value(AUTO_KEY) === 'true',
      daysBefore: Number(value(DAYS_KEY) ?? DEFAULT_DAYS_BEFORE),
    })
  } catch (error) {
    logger.error({ err: error }, 'Error loading recall settings:')
    return NextResponse.json(
      { error: await translateError('Failed to load the recalls') },
      { status: 500 }
    )
  }
}

export async function PUT(request: NextRequest) {
  const { error, hospitalId } = await requireAuthAndRole(['ADMIN'])
  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  try {
    const parsed = settingsSchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) {
      return NextResponse.json(
        { error: await translateError('Days before must be between 0 and 60') },
        { status: 400 }
      )
    }
    for (const [key, value] of [
      [DAYS_KEY, String(parsed.data.daysBefore)],
      [AUTO_KEY, String(parsed.data.autoRemind)],
    ]) {
      await prisma.setting.upsert({
        where: { hospitalId_key: { hospitalId, key } },
        update: { value },
        create: { hospitalId, key, value, category: 'recall' },
      })
    }
    return NextResponse.json(parsed.data)
  } catch (error) {
    logger.error({ err: error }, 'Error saving recall settings:')
    return NextResponse.json(
      { error: await translateError('Failed to save the recall') },
      { status: 500 }
    )
  }
}
