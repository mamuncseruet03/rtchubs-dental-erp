import type { Metadata, Viewport } from 'next'
import { Inter } from 'next/font/google'
import { NextIntlClientProvider } from 'next-intl'
import { getLocale, getMessages } from 'next-intl/server'
import './globals.css'
import { Toaster } from '@/components/ui/toaster'
import { Providers } from '@/components/providers'

const inter = Inter({ subsets: ['latin'] })

export const metadata: Metadata = {
  title: {
    default: 'Dental ERP by RTC Hubs - Open Source Dental Hospital Management Software Bangladesh',
    template: '%s | Dental ERP by RTC Hubs',
  },
  description:
    'Free open-source dental clinic management software for Bangladesh. Patient records, appointment scheduling, VAT billing, inventory, AI-powered treatment planning, insurance claims, tele-dentistry. Built for Bangladeshi dental hospitals and clinics.',
  keywords: [
    'dental software Bangladesh',
    'dental clinic management software',
    'dental hospital management system',
    'dental ERP',
    'dental practice management',
    'open source dental software',
    'free dental software Bangladesh',
    'dental billing software VAT',
    'patient management system dental',
    'appointment scheduling dental',
    'dental clinic software free',
    'hospital management system Bangladesh',
    'HMS Bangladesh',
    'dental records software',
    'AI dental software',
    'tele-dentistry Bangladesh',
    'dental inventory management',
    'dental insurance claims Bangladesh',
    'dental lab management',
    'multi-branch dental software',
  ],
  authors: [{ name: 'Abinauv Selvaraj' }],
  creator: 'Abinauv Selvaraj',
  manifest: '/manifest.json',
  openGraph: {
    type: 'website',
    locale: 'en_IN',
    title: 'Dental ERP by RTC Hubs - Open Source Dental Hospital Management Software',
    description:
      'Free, AI-powered dental clinic management system built for Bangladeshi dental hospitals. Patient records, VAT billing, appointments, inventory, insurance, tele-dentistry and more.',
    siteName: 'Dental ERP by RTC Hubs',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Dental ERP by RTC Hubs - Open Source Dental Hospital Management Software',
    description:
      'Free, AI-powered dental clinic management system for Bangladesh. 16 AI skills, VAT billing, patient portal, tele-dentistry.',
  },
  robots: {
    index: true,
    follow: true,
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Dental ERP by RTC Hubs',
  },
}

export const viewport: Viewport = {
  themeColor: '#293F9B',
  width: 'device-width',
  initialScale: 1,
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Locale and messages come from the request config (lib/i18n/request.ts), which
  // resolves the clinic/user/patient cascade. Passing them to the client provider
  // is what lets client components use useTranslations.
  const locale = await getLocale()
  const messages = await getMessages()

  return (
    <html lang={locale} suppressHydrationWarning>
      <body className={inter.className}>
        <NextIntlClientProvider locale={locale} messages={messages}>
          <Providers>
            {children}
            <Toaster />
          </Providers>
        </NextIntlClientProvider>
      </body>
    </html>
  )
}
