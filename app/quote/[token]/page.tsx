import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { NextIntlClientProvider } from 'next-intl'
import { ClinicLocaleProvider } from '@/components/i18n/clinic-locale-provider'
import { resolvePublicLocale } from '@/lib/i18n/config'
import { prisma } from '@/lib/prisma'
import enIN from '@/messages/en-IN.json'
import enUS from '@/messages/en-US.json'
import deDE from '@/messages/de-DE.json'
import { SharedQuotation } from './shared-quotation'

export const metadata: Metadata = { robots: { index: false }, referrer: 'no-referrer' }

const CATALOGUES: Record<string, typeof enIN> = { 'en-IN': enIN, 'en-US': enUS, 'de-DE': deDE }

/** A quotation the clinic shared, for the patient to read and answer. */
export default async function SharedQuotationPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>
  searchParams: Promise<{ lang?: string | string[] }>
}) {
  const { token } = await params
  // Only the clinic's name shows before the phone number is checked.
  const quotation = await prisma.quotation.findUnique({
    where: { publicToken: token },
    select: {
      status: true,
      hospital: { select: { name: true, locale: true, currency: true, country: true } },
    },
  })
  if (!quotation || quotation.status === 'CANCELLED') notFound()
  const { hospital } = quotation
  const locale = resolvePublicLocale(hospital.locale, (await searchParams).lang)
  const { quotations, billing } = CATALOGUES[locale] ?? enIN
  return (
    <NextIntlClientProvider locale={locale} messages={{ quotations, billing }}>
      <ClinicLocaleProvider currency={hospital.currency} country={hospital.country}>
        <SharedQuotation token={token} clinic={hospital.name} />
      </ClinicLocaleProvider>
    </NextIntlClientProvider>
  )
}
