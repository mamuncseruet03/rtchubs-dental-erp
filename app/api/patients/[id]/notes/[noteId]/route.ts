import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'

type Params = { params: Promise<{ id: string; noteId: string }> }

/** The author's own notes; an admin may change any. */
async function change(request: NextRequest, { params }: Params, data?: object) {
  const { error, hospitalId, user } = await requireAuthAndRole(['ADMIN', 'DOCTOR', 'RECEPTIONIST'])
  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  try {
    const { id: patientId, noteId } = await params
    let update = data
    if (!update) {
      const parsed = z
        .object({ body: z.string().trim().min(1).max(10_000) })
        .safeParse(await request.json().catch(() => null))
      if (!parsed.success) {
        return NextResponse.json(
          { error: await translateError('Write the note first') },
          { status: 400 }
        )
      }
      update = parsed.data
    }
    const { count } = await prisma.patientNote.updateMany({
      where: {
        id: noteId,
        patientId,
        hospitalId,
        deletedAt: null,
        ...(user?.role === 'ADMIN' ? {} : { authorId: user?.id }),
      },
      data: update,
    })
    if (count === 0) {
      return NextResponse.json({ error: await translateError('Note not found') }, { status: 404 })
    }
    return NextResponse.json({ success: true })
  } catch (error) {
    logger.error({ err: error }, 'Error changing note:')
    return NextResponse.json(
      { error: await translateError('Failed to save the note') },
      { status: 500 }
    )
  }
}

export const PUT = (request: NextRequest, context: Params) => change(request, context)
export const DELETE = (request: NextRequest, context: Params) =>
  change(request, context, { deletedAt: new Date() })
