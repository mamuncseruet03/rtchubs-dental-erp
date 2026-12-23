import { NextIntlClientProvider } from 'next-intl'
import { prisma } from '@/lib/prisma'
import { readCheckInToken } from '@/lib/check-in-token'
import { resolvePublicLocale } from '@/lib/i18n/config'
import deDE from '@/messages/de-DE.json'
import enIN from '@/messages/en-IN.json'
import enUS from '@/messages/en-US.json'
import { CheckIn } from './check-in'

const CATALOGUES: Record<string, { schedule: Record<string, unknown> }> = {
  'en-IN': enIN,
  'en-US': enUS,
  'de-DE': deDE,
}

/** Opened by a patient who scanned the code at the front desk. */
export default async function CheckInPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  // The visitor has no account, so the clinic's language is used.
  const claims = await readCheckInToken(token)
  const hospital = claims
    ? await prisma.hospital.findUnique({
        where: { id: claims.hospitalId },
        select: { locale: true },
      })
    : null
  const locale = resolvePublicLocale(hospital?.locale)
  const messages = { schedule: (CATALOGUES[locale] ?? enIN).schedule }

  return (
    <NextIntlClientProvider locale={locale} messages={messages as never}>
      <CheckIn token={token} />
    </NextIntlClientProvider>
  )
}
